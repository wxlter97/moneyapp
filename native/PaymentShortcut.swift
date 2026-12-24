import AppIntents
import Foundation
import Security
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

  /// En el llavero, y legible con el teléfono bloqueado: la automatización corre
  /// al pagar, no cuando se abre la app.
  private static var query: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "payment-shortcut",
      kSecAttrAccount as String: "setup",
    ]
  }

  static func read() -> String? {
    var result: CFTypeRef?
    let lookup = query.merging([kSecReturnData as String: true]) { $1 }
    guard SecItemCopyMatching(lookup as CFDictionary, &result) == errSecSuccess,
      let data = result as? Data
    else { return nil }
    return String(data: data, encoding: .utf8)
  }

  static func write(_ json: String?) -> Bool {
    let deleted = SecItemDelete(query as CFDictionary)
    guard let json else { return deleted == errSecSuccess || deleted == errSecItemNotFound }
    let item = query.merging([
      kSecValueData as String: Data(json.utf8),
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]) { $1 }
    return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
  }

  static func load() -> ShortcutSetup? {
    read().flatMap { try? JSONDecoder().decode(ShortcutSetup.self, from: Data($0.utf8)) }
  }
}

class PaymentShortcut: Module {
  public func definition() -> ModuleDefinition {
    Name("PaymentShortcut")

    Function("read") { () -> String? in ShortcutSetup.read() }

    Function("write") { (json: String?) -> Bool in ShortcutSetup.write(json) }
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
  case offline
  case server(String)

  var localizedStringResource: LocalizedStringResource {
    switch self {
    case .notActivated:
      return "Activá la cartera en porksupuesto: Herramientas → Atajos."
    case .chooseWallet:
      return "Tenés varias carteras activadas. Elegí en el atajo cuál usar."
    case .noAmount:
      return "No llegó ningún monto, así que no se registró nada. Si solo estabas probando el atajo, está listo."
    case .offline:
      return "No se pudo conectar con porksupuesto. El pago no se registró."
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

  private struct Reply: Decodable {
    let detail: String?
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
    guard let setup = ShortcutSetup.load(), let url = URL(string: setup.url) else {
      throw PaymentError.notActivated
    }
    let saved = try savedWallet(in: setup)

    let amount = (amount ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    guard amount.contains(where: \.isNumber) else { throw PaymentError.noAmount }
    // Sin comercio igual se registra: el gasto existió.
    let merchant = (merchant ?? "").trimmingCharacters(in: .whitespacesAndNewlines)

    var request = URLRequest(url: url, timeoutInterval: 20)
    request.httpMethod = "POST"
    request.setValue("Bearer \(saved.token)", forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try JSONEncoder().encode([
      "amount": String(amount.prefix(40)),
      "merchant": merchant.isEmpty ? "Apple Pay" : String(merchant.prefix(255)),
    ])

    let data: Data
    let response: URLResponse
    do {
      (data, response) = try await URLSession.shared.data(for: request)
    } catch {
      throw PaymentError.offline
    }

    let reply = try? JSONDecoder().decode(Reply.self, from: data)
    switch (response as? HTTPURLResponse)?.statusCode ?? 0 {
    case 200, 201, 202:
      // Sin devolver texto: Atajos pediría un permiso más para mostrarlo.
      return .result()
    case 409:
      // Puede ser otro pago igual: como error, el iPhone avisa y no se pierde.
      throw PaymentError.server(
        "Ya hay un gasto de \(amount) en esta cartera. Si este pago es otro, registralo a mano.")
    case 401:
      throw PaymentError.notActivated
    default:
      throw PaymentError.server(reply?.detail ?? "porksupuesto no pudo registrar el pago.")
    }
  }
}
