import AppIntents
import Foundation
import Security
import UIKit
import UserNotifications
internal import ExpoModulesCore
internal import ExpoNotifications

/// Lo que la app le deja a la acción de Atajos (ver `src/lib/paymentShortcut.ts`).
struct ShortcutSetup: Codable {
  struct Wallet: Codable {
    let id: String
    let name: String
    let token: String

    func request(_ url: URL, body: [String: String]) -> URLRequest {
      var request = URLRequest(url: url, timeoutInterval: 20)
      request.httpMethod = "POST"
      request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.httpBody = try? JSONEncoder().encode(body)
      return request
    }
  }

  let url: String
  let wallets: [Wallet]

  private static let store = Vault(account: "setup")

  static func read() -> String? {
    store.read().flatMap { String(data: $0, encoding: .utf8) }
  }

  static func write(_ json: String?) -> Bool {
    store.write(json.map { Data($0.utf8) })
  }

  static func load() -> ShortcutSetup? {
    store.read().flatMap { try? JSONDecoder().decode(ShortcutSetup.self, from: $0) }
  }
}

/// En el llavero, y legible con el teléfono bloqueado: la automatización corre
/// al pagar, no cuando se abre la app.
struct Vault {
  let account: String

  private var query: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "payment-shortcut",
      kSecAttrAccount as String: account,
    ]
  }

  func read() -> Data? {
    var result: CFTypeRef?
    let lookup = query.merging([kSecReturnData as String: true]) { $1 }
    guard SecItemCopyMatching(lookup as CFDictionary, &result) == errSecSuccess else { return nil }
    return result as? Data
  }

  func write(_ data: Data?) -> Bool {
    guard let data else {
      let deleted = SecItemDelete(query as CFDictionary)
      return deleted == errSecSuccess || deleted == errSecItemNotFound
    }
    let changes: [String: Any] = [
      kSecValueData as String: data,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]
    // Actualizar en vez de borrar y crear: si falla, queda lo que había.
    let updated = SecItemUpdate(query as CFDictionary, changes as CFDictionary)
    if updated != errSecItemNotFound { return updated == errSecSuccess }
    return SecItemAdd(query.merging(changes) { $1 } as CFDictionary, nil) == errSecSuccess
  }
}

// MARK: - Envío

struct Payment: Codable {
  /// El servidor lo usa como id del gasto: enviarlo dos veces no lo repite.
  let id: String
  let walletId: String
  let amount: String
  let merchant: String
  /// El día en que se pagó, no el día en que se pudo enviar.
  let date: String

  init(walletId: String, amount: String, merchant: String) {
    id = UUID().uuidString.lowercased()
    self.walletId = walletId
    self.amount = amount
    self.merchant = merchant
    let day = DateFormatter()
    day.locale = Locale(identifier: "en_US_POSIX")
    day.dateFormat = "yyyy-MM-dd"
    date = day.string(from: Date())
  }
}

enum Delivery {
  case registered(Message)
  /// Sin señal, o el servidor no pudo: se reintenta.
  case failed
  /// La cartera ya no está activada: espera a que se active de nuevo.
  case notActivated
  case rejected(String)
}

/// Lo que contesta el servidor, a un pago o a la categoría elegida en su aviso.
struct Reply: Decodable {
  let detail: String?
  let category: String?
  let category_guessed: Bool?
  let transaction_id: String?
  let import_id: String?
  /// Otras categorías posibles. Un servidor viejo no las manda.
  let options: [CategoryOption]?

  func message(status: Int, about payment: PaymentInfo) -> Message {
    let place = "\(payment.merchant) · \(payment.walletName)"
    if status == 202 {
      return Message(
        title: "Por revisar: \(payment.amount)",
        body: options?.isEmpty == false
          ? "\(place). Mantené presionado para elegir la categoría."
          : "\(place). \(detail ?? "Quedó en Importaciones.")",
        data: ["type": "email_import_pending", "log_id": import_id ?? ""],
        options: options ?? [], itemId: import_id, payment: payment)
    }
    let category = category ?? ""
    return Message(
      title: category.isEmpty ? "\(payment.amount) registrado" : "\(payment.amount) en \(category)",
      body: category_guessed == true ? "\(place). Revisá si la categoría es esa." : place,
      data: ["type": "payment_registered", "transaction_id": transaction_id ?? ""],
      options: options ?? [], itemId: transaction_id, payment: payment)
  }
}

/// Todo pago se guarda antes de enviarlo y se borra cuando el servidor contesta.
actor PaymentQueue {
  static let shared = PaymentQueue()

  private let store = Vault(account: "queue")
  /// Mientras se espera una respuesta el actor atiende otras llamadas.
  private var sending: Set<String> = []

  func all() -> [Payment] {
    store.read().flatMap { try? JSONDecoder().decode([Payment].self, from: $0) } ?? []
  }

  private func save(_ payments: [Payment]) -> Bool {
    store.write(payments.isEmpty ? nil : try? JSONEncoder().encode(payments))
  }

  func add(_ payment: Payment) -> Bool { save(all() + [payment]) }

  func clear() { _ = store.write(nil) }

  func deliver(_ payment: Payment) async -> Delivery? {
    guard sending.insert(payment.id).inserted else { return nil }
    defer { sending.remove(payment.id) }
    let delivery = await Self.send(payment)
    switch delivery {
    case .registered, .rejected:
      _ = save(all().filter { $0.id != payment.id })
    case .failed, .notActivated:
      break
    }
    return delivery
  }

  /// Envía lo que quedó guardado. Devuelve cuántos entraron.
  func flush() async -> Int {
    var sent = 0
    for payment in all() {
      switch await deliver(payment) {
      case .registered(let message):
        sent += 1
        await Notice.post(message)
      case .rejected(let reason):
        await Notice.post(
          Message(
            title: "No se registró un pago de \(payment.amount)",
            body: "\(payment.merchant), \(payment.date). \(reason) Registralo a mano."))
      case .failed:
        return sent
      case .notActivated, nil:
        continue
      }
    }
    return sent
  }

  private static func send(_ payment: Payment) async -> Delivery {
    guard let setup = ShortcutSetup.load(), let url = URL(string: setup.url),
      let wallet = setup.wallets.first(where: { $0.id == payment.walletId })
    else { return .notActivated }

    let request = wallet.request(
      url,
      body: [
        "amount": payment.amount,
        "merchant": payment.merchant,
        "date": payment.date,
        "client_id": payment.id,
      ])
    guard let (data, response) = try? await URLSession.shared.data(for: request) else {
      return .failed
    }

    let reply = try? JSONDecoder().decode(Reply.self, from: data)
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    switch status {
    case 200, 201, 202:
      guard let reply else { return .failed }  // no es nuestro servidor (un Wi-Fi con portal)
      return .registered(
        reply.message(
          status: status,
          about: PaymentInfo(
            walletId: wallet.id, walletName: wallet.name, amount: payment.amount,
            merchant: payment.merchant)))
    case 401:
      return .notActivated
    case 408, 429:
      return .failed
    case 409:
      return .rejected("Ya hay un gasto igual en esa cartera.")
    case 400..<500:
      guard let reply else { return .failed }  // tampoco contestó nuestro servidor
      return .rejected(reply.detail ?? "porksupuesto no lo aceptó.")
    default:
      return .failed
    }
  }
}

// MARK: - Avisos

struct CategoryOption: Codable {
  let id: String
  let name: String
}

struct PaymentInfo: Codable {
  let walletId: String
  let walletName: String
  let amount: String
  let merchant: String
}

struct Message {
  let title: String
  let body: String
  var data: [String: String] = [:]
  /// Van como botones del aviso. Necesitan saber qué gasto (`itemId`) y de qué pago.
  var options: [CategoryOption] = []
  var itemId: String?
  var payment: PaymentInfo?
}

enum Notice {
  private static let buttonsPrefix = "pago:"
  private static let actionPrefix = "categoria:"

  static func allowed() async -> Bool {
    let status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
    return status == .authorized || status == .provisional
  }

  /// Aviso local: no necesita el servicio de push de Apple. `quiet` es para el que
  /// contesta a un botón: la persona ya está mirando.
  static func post(_ message: Message, quiet: Bool = false) async {
    guard await allowed() else { return }
    let content = UNMutableNotificationContent()
    content.title = message.title
    content.body = message.body
    content.sound = quiet ? nil : .default
    content.userInfo = message.data
    if let itemId = message.itemId, let payment = message.payment, !message.options.isEmpty,
      let saved = try? JSONEncoder().encode(payment)
    {
      content.userInfo["item_id"] = itemId
      content.userInfo["payment"] = String(data: saved, encoding: .utf8)
      content.categoryIdentifier = await registerButtons(message.options)
    }
    try? await UNUserNotificationCenter.current().add(
      UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
  }

  /// iOS pide declarar los botones antes de mostrarlos. Los mismos se declaran una vez, y
  /// se sacan los que ya no usa ningún aviso a la vista.
  private static func registerButtons(_ options: [CategoryOption]) async -> String {
    let center = UNUserNotificationCenter.current()
    let id = buttonsPrefix + options.map { "\($0.id)=\($0.name)" }.joined(separator: ",")
    let current = await center.notificationCategories()
    if current.contains(where: { $0.identifier == id }) { return id }

    let inUse = Set(await center.deliveredNotifications().map(\.request.content.categoryIdentifier))
    let kept = current.filter {
      !$0.identifier.hasPrefix(buttonsPrefix) || inUse.contains($0.identifier)
    }
    let actions = options.prefix(4).map {
      UNNotificationAction(identifier: actionPrefix + $0.id, title: $0.name)
    }
    center.setNotificationCategories(
      kept.union([UNNotificationCategory(identifier: id, actions: actions, intentIdentifiers: [])]))
    // Se guardan aparte: sin releerlas, el aviso puede salir antes, sin botones.
    _ = await center.notificationCategories()
    return id
  }

  static func chosenCategory(_ response: UNNotificationResponse) -> String? {
    guard response.actionIdentifier.hasPrefix(actionPrefix) else { return nil }
    return String(response.actionIdentifier.dropFirst(actionPrefix.count))
  }

  /// Guarda la categoría elegida y avisa cómo quedó.
  static func choose(_ category: String, in content: UNNotificationContent) async {
    guard let itemId = content.userInfo["item_id"] as? String,
      let saved = content.userInfo["payment"] as? String,
      let payment = try? JSONDecoder().decode(PaymentInfo.self, from: Data(saved.utf8))
    else { return }

    if let setup = ShortcutSetup.load(),
      let wallet = setup.wallets.first(where: { $0.id == payment.walletId }),
      let url = URL(string: "\(setup.url)\(itemId)/category/"),
      let (data, response) = try? await URLSession.shared.data(
        for: wallet.request(url, body: ["category": category])),
      let status = (response as? HTTPURLResponse)?.statusCode, status == 200 || status == 202,
      let reply = try? JSONDecoder().decode(Reply.self, from: data)
    {
      await post(reply.message(status: status, about: payment), quiet: true)
      return
    }
    await post(
      Message(
        title: "No se guardó la categoría",
        body: "\(payment.amount) en \(payment.merchant). Tocá para elegirla en la app.",
        data: content.userInfo.reduce(into: [:]) { data, item in
          if let key = item.key as? String, let value = item.value as? String { data[key] = value }
        }))
  }
}

/// Recibe los botones del aviso. La app los atiende sin abrirse, así que esto no puede
/// esperar a que arranque el JavaScript: lo inicia `AppDelegate` (ver `app.config.js`).
final class NoticeButtons: NotificationDelegate {
  private static let shared = NoticeButtons()

  static func start() { NotificationCenterManager.shared.addDelegate(shared) }

  func didReceive(
    _ response: UNNotificationResponse, completionHandler: @escaping () -> Void
  ) -> Bool {
    guard let category = Notice.chosenCategory(response) else { return false }
    let content = response.notification.request.content
    // expo-notifications da el aviso por atendido enseguida: sin esto, iOS duerme la app
    // antes de que conteste el servidor.
    let app = UIApplication.shared
    var task = UIBackgroundTaskIdentifier.invalid
    task = app.beginBackgroundTask { app.endBackgroundTask(task) }
    Task { @MainActor in
      await Notice.choose(category, in: content)
      app.endBackgroundTask(task)
    }
    return true
  }
}

class PaymentShortcut: Module {
  public func definition() -> ModuleDefinition {
    Name("PaymentShortcut")

    Function("read") { () -> String? in ShortcutSetup.read() }

    Function("write") { (json: String?) -> Bool in ShortcutSetup.write(json) }

    AsyncFunction("pending") { () async -> Int in await PaymentQueue.shared.all().count }

    AsyncFunction("flush") { () async -> Int in await PaymentQueue.shared.flush() }

    AsyncFunction("clearPending") { () async in await PaymentQueue.shared.clear() }
  }
}

// MARK: - Acción para la app Atajos

struct WalletEntity: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Cartera"
  static let defaultQuery = WalletQuery()

  let id: String
  let name: String

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct WalletQuery: EntityQuery {
  private func all() -> [WalletEntity] {
    (ShortcutSetup.load()?.wallets ?? []).map { WalletEntity(id: $0.id, name: $0.name) }
  }

  func entities(for identifiers: [String]) async throws -> [WalletEntity] {
    all().filter { identifiers.contains($0.id) }
  }

  func suggestedEntities() async throws -> [WalletEntity] { all() }

  /// Con una sola cartera activada no hay nada que elegir.
  func defaultResult() async -> WalletEntity? {
    let wallets = all()
    return wallets.count == 1 ? wallets.first : nil
  }
}

enum PaymentError: Error, CustomLocalizedStringResourceConvertible {
  case notActivated
  case chooseWallet
  case noAmount
  case saved
  case savedNotActivated
  case server(String)

  var localizedStringResource: LocalizedStringResource {
    switch self {
    case .notActivated:
      return "Activá la cartera en porksupuesto: Herramientas → Atajos."
    case .chooseWallet:
      return "Tenés varias carteras activadas. Elegí en el atajo cuál usar."
    case .noAmount:
      return "No llegó ningún monto, así que no se registró nada. Si solo estabas probando el atajo, está listo."
    case .saved:
      return "Sin conexión. El pago quedó guardado y se registra cuando abras porksupuesto."
    case .savedNotActivated:
      return "El pago quedó guardado. Para registrarlo, activá de nuevo la cartera en porksupuesto: Herramientas → Atajos."
    case .server(let message):
      return "\(message)"
    }
  }
}

struct RegisterPaymentIntent: AppIntent {
  static let title: LocalizedStringResource = "Registrar pago"
  static let description = IntentDescription("Registra en porksupuesto un pago hecho con Apple Pay.")
  static let openAppWhenRun = false

  // Los nombres son los que usa Atajos para los datos de la transacción. Son
  // opcionales para que la automatización nunca se quede esperando una respuesta.
  @Parameter(title: "Cantidad", description: "La cantidad de la transacción.")
  var amount: String?

  @Parameter(title: "Comercio", description: "El comercio de la transacción.")
  var merchant: String?

  @Parameter(title: "Cartera", description: "Si activaste una sola, se usa esa.")
  var wallet: WalletEntity?

  static var parameterSummary: some ParameterSummary {
    Summary("Registrar \(\.$amount) de \(\.$merchant) en \(\.$wallet)")
  }

  private func savedWallet(in setup: ShortcutSetup) throws -> ShortcutSetup.Wallet {
    if let wallet {
      guard let saved = setup.wallets.first(where: { $0.id == wallet.id }) else {
        throw PaymentError.notActivated
      }
      return saved
    }
    guard let only = setup.wallets.first else { throw PaymentError.notActivated }
    guard setup.wallets.count == 1 else { throw PaymentError.chooseWallet }
    return only
  }

  func perform() async throws -> some IntentResult {
    guard let setup = ShortcutSetup.load() else {
      throw PaymentError.notActivated
    }
    let saved = try savedWallet(in: setup)

    let amount = (amount ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    guard amount.contains(where: \.isNumber) else { throw PaymentError.noAmount }
    // Sin comercio igual se registra: el gasto existió.
    let merchant = (merchant ?? "").trimmingCharacters(in: .whitespacesAndNewlines)

    let payment = Payment(
      walletId: saved.id, amount: String(amount.prefix(40)),
      merchant: merchant.isEmpty ? "Apple Pay" : String(merchant.prefix(255)))
    // Antes de enviarlo: iOS puede cortar la acción en cualquier momento.
    let stored = await PaymentQueue.shared.add(payment)

    // Sin devolver texto: Atajos pediría un permiso más para mostrarlo. Lo que
    // falla sí va como error, que el iPhone siempre muestra.
    switch await PaymentQueue.shared.deliver(payment) {
    case .registered(let message):
      await Notice.post(message)
      _ = await PaymentQueue.shared.flush()
    case .rejected(let reason):
      throw PaymentError.server("No se registró el pago de \(amount). \(reason)")
    case .failed:
      guard stored else {
        throw PaymentError.server("Sin conexión. El pago de \(amount) no se registró.")
      }
      guard await Notice.allowed() else { throw PaymentError.saved }
      await Notice.post(
        Message(
          title: "Sin conexión: \(amount) guardado",
          body: "\(payment.merchant). Se registra cuando abras la app o con tu próximo pago."))
    case .notActivated:
      throw stored ? PaymentError.savedNotActivated : PaymentError.notActivated
    case nil:
      break  // lo está enviando la app, que avisa
    }
    return .result()
  }
}
