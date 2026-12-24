import AppIntents
import Foundation
import Security
import UserNotifications
internal import ExpoModulesCore

/// Lo que la app le deja a la acción de Atajos (ver `src/lib/paymentShortcut.ts`).
struct ShortcutSetup: Codable {
  struct Wallet: Codable {
    let id: String
    let name: String
    let token: String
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
  case registered(title: String, body: String, data: [String: String])
  /// Sin señal, o el servidor no pudo: se reintenta.
  case failed
  /// La cartera ya no está activada: espera a que se active de nuevo.
  case notActivated
  case rejected(String)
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
      case .registered(let title, let body, let data):
        sent += 1
        await Notice.post(title: title, body: body, data: data)
      case .rejected(let reason):
        await Notice.post(
          title: "No se registró un pago de \(payment.amount)",
          body: "\(payment.merchant), \(payment.date). \(reason) Registralo a mano.")
      case .failed:
        return sent
      case .notActivated, nil:
        continue
      }
    }
    return sent
  }

  private struct Reply: Decodable {
    let detail: String?
    let category: String?
    let category_guessed: Bool?
    let transaction_id: String?
    let import_id: String?
  }

  private static func send(_ payment: Payment) async -> Delivery {
    guard let setup = ShortcutSetup.load(), let url = URL(string: setup.url),
      let wallet = setup.wallets.first(where: { $0.id == payment.walletId })
    else { return .notActivated }

    var request = URLRequest(url: url, timeoutInterval: 20)
    request.httpMethod = "POST"
    request.setValue("Bearer \(wallet.token)", forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try? JSONEncoder().encode([
      "amount": payment.amount,
      "merchant": payment.merchant,
      "date": payment.date,
      "client_id": payment.id,
    ])
    guard let (data, response) = try? await URLSession.shared.data(for: request) else {
      return .failed
    }

    let reply = try? JSONDecoder().decode(Reply.self, from: data)
    let place = "\(payment.merchant) · \(wallet.name)"
    switch (response as? HTTPURLResponse)?.statusCode ?? 0 {
    case 202:
      guard let reply else { return .failed }  // no es nuestro servidor (un Wi-Fi con portal)
      return .registered(
        title: "Por revisar: \(payment.amount)",
        body: "\(place). \(reply.detail ?? "Quedó en Importaciones.")",
        data: ["type": "email_import_pending", "log_id": reply.import_id ?? ""])
    case 200, 201:
      guard let reply else { return .failed }
      let category = reply.category ?? ""
      return .registered(
        title: category.isEmpty ? "\(payment.amount) registrado" : "\(payment.amount) en \(category)",
        body: reply.category_guessed == true ? "\(place). Revisá si la categoría es esa." : place,
        data: ["type": "payment_registered", "transaction_id": reply.transaction_id ?? ""])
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

enum Notice {
  static func allowed() async -> Bool {
    let status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
    return status == .authorized || status == .provisional
  }

  /// Aviso local: no necesita el servicio de push de Apple.
  static func post(title: String, body: String, data: [String: String] = [:]) async {
    guard await allowed() else { return }
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = body
    content.sound = .default
    content.userInfo = data
    try? await UNUserNotificationCenter.current().add(
      UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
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
    case .registered(let title, let body, let data):
      await Notice.post(title: title, body: body, data: data)
      _ = await PaymentQueue.shared.flush()
    case .rejected(let reason):
      throw PaymentError.server("No se registró el pago de \(amount). \(reason)")
    case .failed:
      guard stored else {
        throw PaymentError.server("Sin conexión. El pago de \(amount) no se registró.")
      }
      guard await Notice.allowed() else { throw PaymentError.saved }
      await Notice.post(
        title: "Sin conexión: \(amount) guardado",
        body: "\(payment.merchant). Se registra cuando abras la app o con tu próximo pago.")
    case .notActivated:
      throw stored ? PaymentError.savedNotActivated : PaymentError.notActivated
    case nil:
      break  // lo está enviando la app, que avisa
    }
    return .result()
  }
}
