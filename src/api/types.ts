/**
 * Tipos del API v1 (escritos a mano a partir de los serializers del backend).
 *
 * NOTA: los montos viajan como `string` (DecimalField de DRF). Usa los helpers
 * de `@/lib/money` para operar con ellos; no hagas `Number(x)` a ciegas.
 *
 * Cuando el backend estabilice el esquema, esto puede regenerarse desde
 * `GET /api/schema/` con `openapi-typescript`.
 */

export type UUID = string;
/** Decimal serializado como string, p. ej. "1234.56". */
export type Money = string;
/** Fecha ISO `YYYY-MM-DD`. */
export type ISODate = string;
/** Datetime ISO 8601. */
export type ISODateTime = string;

// ---------------------------------------------------------------------------
// Paginación (rest_framework.pagination.LimitOffsetPagination, PAGE_SIZE=50)
// ---------------------------------------------------------------------------
export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

/** `GET /transactions/totals/`: ingresos y gastos de lo que cumple el filtro, por moneda. */
export interface TransactionTotals {
  currency: string;
  income: string;
  expenses: string;
  /** Lo apartado menos lo retirado: ni ingreso ni gasto. */
  savings: string;
}

// ---------------------------------------------------------------------------
// Auth / usuario
// ---------------------------------------------------------------------------
export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  /** La llena "Continuar con Google"; vacía para cuentas usuario/contraseña. */
  profile_photo_url: string;
  /** true = puede entrar con "Continuar con Google" (se creó así, o lo vinculó después). */
  google_linked: boolean;
  /** true = pide un código además de la contraseña al iniciar sesión (ver Herramientas → Seguridad). */
  two_factor_enabled: boolean;
  /** true = puede entrar con usuario/contraseña. false en una cuenta que
   * entró solo por Google y todavía no le agregó una (ver Herramientas →
   * Cuenta → Contraseña). */
  has_password: boolean;
  /** false en cuentas nuevas hasta que terminan o saltan el tour de bienvenida
   * (`(app)/onboarding.tsx`); las cuentas de antes de este campo ya nacen en true. */
  onboarding_completed: boolean;
  date_joined: ISODateTime;
}

export interface TokenPairResponse {
  access: string;
  refresh: string;
}

export interface RegisterResponse extends TokenPairResponse {
  user: User;
}

export interface GoogleLoginResponse extends TokenPairResponse {
  user: User;
  /** true = primera vez que entra con esta cuenta (se creó recién). */
  created: boolean;
}

/** Respuesta de POST /auth/token/ cuando el usuario tiene 2FA activo: en vez
 * de tokens, un challenge de vida corta para el segundo paso
 * (`twoFactor.verify`). */
export interface TwoFactorRequiredResponse {
  two_factor_required: true;
  mfa_token: string;
}

export interface TwoFactorStatus {
  enabled: boolean;
}

/** POST /auth/2fa/setup/ -- secreto pendiente de confirmar (todavía no sirve
 * para el login hasta `twoFactor.enable`). */
export interface TwoFactorSetupResponse {
  secret: string;
  otpauth_url: string;
}

/** POST /auth/2fa/backup-codes/ -- los códigos vienen en claro UNA sola vez;
 * hay que mostrarlos para que el usuario los guarde. */
export interface TwoFactorBackupCodesResponse {
  backup_codes: string[];
}

/** POST /auth/2fa/enable/ -- igual que arriba, más la confirmación explícita. */
export interface TwoFactorEnableResponse extends TwoFactorBackupCodesResponse {
  enabled: true;
}

export interface TwoFactorVerifyResponse extends TokenPairResponse {
  user: User;
}

// ---------------------------------------------------------------------------
// Workspaces
// ---------------------------------------------------------------------------
export type WorkspaceRole = 'owner' | 'member' | '';

/** Cadencia de `CategoryBudget` -- una sola por workspace, no por categoría
 * (ver `apps.common.periods` en el backend). */
export type BudgetPeriod = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export interface Workspace {
  id: UUID;
  name: string;
  role: WorkspaceRole;
  member_count: number;
  /** Moneda en la que se expresan los totales agregados (patrimonio, presupuesto, flujo). */
  base_currency: string;
  /** Cadencia del presupuesto (diario/semanal/quincenal/mensual/anual). */
  budget_period: BudgetPeriod;
  /** Día en que arranca la semana del presupuesto semanal: 0 = lunes … 6 = domingo. */
  week_start_day: number;
  /** Interruptor global de la provisión acumulada: apagado, ninguna categoría
   * acumula sobrante (manda sobre `Category.rollover_surplus`). */
  rollover_surplus: boolean;
  inbound_token: string;
  inbound_email: string;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

/** Tasa manual: 1 `currency` = `rate_to_base` de la moneda base del workspace. */
export interface ExchangeRate {
  id: UUID;
  currency: string;
  rate_to_base: string;
  updated_at: ISODateTime;
}

export interface Membership {
  id: UUID;
  user: number;
  username: string;
  /** Nombre y apellido si los cargó; si no, el usuario. */
  display_name: string;
  user_email: string;
  role: Exclude<WorkspaceRole, ''>;
  joined_at: ISODateTime;
}

export type InvitationStatus = 'pending' | 'accepted' | 'declined';

/**
 * Invitación a un workspace por correo, para alguien sin cuenta todavía.
 * `POST /memberships/` devuelve esto (202) en vez de un Membership (201)
 * cuando el correo no corresponde a un usuario ya registrado.
 */
export interface Invitation {
  id: UUID;
  workspace: UUID;
  workspace_name: string;
  email: string;
  role: Exclude<WorkspaceRole, ''>;
  status: InvitationStatus;
  token: string;
  invited_by_name: string | null;
  created_at: ISODateTime;
  responded_at: ISODateTime | null;
}

/**
 * Credencial de larga duración para un Atajo de Apple Shortcuts (u otro
 * cliente externo). `token` sólo viene poblado en la respuesta de creación
 * — después ni el dueño puede volver a leer el valor real, sólo revocarlo.
 */
export interface PersonalAccessToken {
  id: UUID;
  name: string;
  wallet: UUID;
  wallet_name: string;
  prefix: string;
  token: string | null;
  last_used_at: ISODateTime | null;
  created_at: ISODateTime;
}

/** Qué recordatorios push quiere recibir el usuario (una fila, no por workspace). */
export interface NotificationPreferences {
  remind_recurring: boolean;
  remind_installments: boolean;
  warn_budget: boolean;
  /** % del presupuesto de una categoría a partir del cual avisar (50-100). */
  budget_threshold_pct: number;
  /** Cartera por debajo de su propio `Wallet.low_balance_threshold`. */
  remind_low_balance: boolean;
  /** Vencimiento del ESTADO DE CUENTA completo de una tarjeta (no cuota por
   * cuota, eso ya es `remind_installments`). */
  warn_statement_due: boolean;
  /** Con cuántos días de anticipación avisar (1-14). */
  statement_due_days_before: number;
  /** Patrones de comportamiento de gasto (fin de semana, post-cobro, gasto
   * hormiga, día pico, categoría/frecuencia en alza) -- un solo toggle para
   * los seis, ver `apps.reports.services.behavior_insights` en el backend. */
  warn_insights: boolean;
  /** Un mensaje mensual (redactado por IA, o el texto de respaldo si no hay)
   * que conecta los mismos patrones de arriba -- toggle propio, independiente
   * de `warn_insights` (ver `apps.ai.summary` en el backend). */
  warn_monthly_summary: boolean;
  /** Corte de la tarjeta a 2 días: lo que se compre después entra al estado
   * siguiente. */
  warn_statement_cutoff: boolean;
  /** Resumen de la semana anterior, los lunes. */
  warn_weekly_summary: boolean;
  /** Dejaron de entrar los pagos de una cartera que se registraba sola. */
  warn_imports_stopped: boolean;
  /** Push al llegar un correo del banco. El aviso dentro de la app queda igual. */
  push_imports: boolean;
}

export type NotificationKind =
  | 'statement_cutoff'
  | 'weekly_summary'
  | 'imports_stopped'
  | 'import_registered'
  | 'import_failed'
  | 'invitation'
  | 'email_import_pending'
  | 'recurring_due'
  | 'installment_due'
  | 'budget_threshold'
  | 'low_balance'
  | 'statement_due'
  | 'statement_closed'
  | 'statement_overdue'
  | 'insight'
  | 'monthly_summary'
  | 'price_increase'
  | 'period_review'
  | 'subscription_renewal_due'
  | 'subscription_expired';

/** `resolved` = ya se resolvió desde su propia pantalla (invitación
 * aceptada/rechazada, correo confirmado/rechazado) -- sigue en el
 * historial, pero ya no pide acción. */
export type NotificationStatus = 'unread' | 'read' | 'resolved';

/** Nombrado `AppNotification` (no `Notification`) para no chocar con el
 * tipo global `Notification` de la Web Notification API. */
export interface AppNotification {
  id: UUID;
  kind: NotificationKind;
  title: string;
  body: string;
  /** Mismo contrato `{type, workspace, ...}` que ya trae el payload de un
   * push -- ver `routeForNotification` en `@/lib/notificationRouting`. */
  data: Record<string, unknown>;
  status: NotificationStatus;
  workspace: UUID | null;
  created_at: ISODateTime;
}

// ---------------------------------------------------------------------------
// Carteras (Wallet) / patrimonio
// ---------------------------------------------------------------------------
export type Visibility = 'shared' | 'private';

/** gasto · ahorro · deuda · activo */
export type WalletPurpose = 'spending' | 'savings' | 'debt' | 'asset';

export const WALLET_PURPOSES: WalletPurpose[] = ['spending', 'savings', 'debt', 'asset'];

export const PURPOSE_LABEL: Record<WalletPurpose, string> = {
  spending: 'Gasto',
  savings: 'Ahorro',
  debt: 'Deuda',
  asset: 'Activo',
};

/** Subtipo de cartera (estilo Buddy): banco · crédito · efectivo · personalizada */
export type WalletKind = 'bank' | 'credit' | 'cash' | 'custom';

export const WALLET_KINDS: WalletKind[] = ['bank', 'credit', 'cash', 'custom'];

export const WALLET_KIND_LABEL: Record<WalletKind, string> = {
  bank: 'Banco',
  credit: 'Crédito',
  cash: 'Efectivo',
  custom: 'Personalizada',
};

export type SavingsInterestRatePeriod = 'monthly' | 'annual';
export type SavingsInterestCompounding = 'daily' | 'biweekly' | 'monthly' | 'annual';

export const SAVINGS_INTEREST_RATE_PERIOD_LABEL: Record<SavingsInterestRatePeriod, string> = {
  monthly: 'Mensual',
  annual: 'Anual',
};

export const SAVINGS_INTEREST_COMPOUNDING_LABEL: Record<SavingsInterestCompounding, string> = {
  daily: 'Diaria',
  biweekly: 'Quincenal',
  monthly: 'Mensual',
  annual: 'Anual',
};

export interface Wallet {
  id: UUID;
  name: string;
  purpose: WalletPurpose;
  kind: WalletKind;
  /** Color de acento hex "#RRGGBB"; "" = color por defecto del tipo. */
  color: string;
  parent: UUID | null;
  currency: string;
  opening_balance: Money;
  /** Saldo propio (sin hijos). */
  current_balance: Money;
  /** Saldo propio + el de los descendientes. */
  aggregated_balance: Money;
  counts_toward_net_worth: boolean;
  /** Avisa (push) si `current_balance` cae por debajo de esto, en la moneda
   * de esta cartera. `null` = sin aviso. */
  low_balance_threshold: Money | null;
  /** Límite de la tarjeta de crédito (solo `kind: 'credit'`). */
  credit_limit: Money | null;
  /** Crédito disponible = límite + saldo; null si no es tarjeta con límite. */
  available_credit: Money | null;
  goal_amount: Money | null;
  goal_date: ISODate | null;
  monthly_contribution: Money | null;
  /** Un ahorro que cuenta como fondo de emergencia. */
  is_emergency_fund: boolean;
  /** Tasa de interés a ganar (solo `purpose: 'savings'`). `null` = no configurada. */
  savings_interest_rate: string | null;
  savings_interest_rate_period: SavingsInterestRatePeriod;
  savings_interest_compounding: SavingsInterestCompounding;
  /** current_balance / goal_amount, o null si no hay meta. */
  progress_pct: number | null;
  card_last4: string | null;
  /** Plásticos adicionales de esta MISMA cuenta (titular + adicionales
   * comparten saldo/límite/estado de cuenta) -- una compra con cualquiera
   * de ellos, o con `card_last4`, cae en esta cartera. */
  extra_cards: WalletCard[];
  billing_cycle_day: number | null;
  payment_due_day: number | null;
  interest_rate: string | null;
  /** Pago mínimo = max(piso, % del saldo al corte). Ambos null = sin mínimo. */
  min_payment_pct: string | null;
  min_payment_floor: string | null;
  due_date: ISODate | null;
  counterparty: string;
  /** Banco emisor (opcional), para detectar sola esta cartera al llegar un correo bancario. */
  bank_schema: UUID | null;
  bank_name: string | null;
  /** Producto de tarjeta (catálogo de lealtad, opcional) -- sólo tarjetas de
   * crédito. De acá salen los programas de puntos/cashback/descuento. */
  card_product: UUID | null;
  card_product_name: string | null;
  card_bank_name: string | null;
  visibility: Visibility;
  owner: number | null;
  is_active: boolean;
  /** Archivada: oculta de la lista, pero sigue contando al patrimonio. */
  is_archived: boolean;
  sort_order: number;
  is_default: boolean;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

/** Un plástico adicional de una cartera (ver `Wallet.extra_cards`). Sin
 * `id`: la lista se manda completa y reemplaza a la anterior entera. */
export interface WalletCard {
  last4: string;
  label?: string;
}

/** Payload de alta/edición de cartera. */
export interface WalletInput {
  name: string;
  purpose: WalletPurpose;
  kind?: WalletKind;
  color?: string;
  parent?: UUID | null;
  currency?: string;
  opening_balance?: Money;
  counts_toward_net_worth?: boolean;
  low_balance_threshold?: Money | null;
  credit_limit?: Money | null;
  goal_amount?: Money | null;
  goal_date?: ISODate | null;
  monthly_contribution?: Money | null;
  is_emergency_fund?: boolean;
  savings_interest_rate?: string | null;
  savings_interest_rate_period?: SavingsInterestRatePeriod;
  savings_interest_compounding?: SavingsInterestCompounding;
  card_last4?: string | null;
  extra_cards?: WalletCard[];
  billing_cycle_day?: number | null;
  payment_due_day?: number | null;
  interest_rate?: string | null;
  min_payment_pct?: string | null;
  min_payment_floor?: string | null;
  due_date?: ISODate | null;
  counterparty?: string;
  bank_schema?: UUID | null;
  card_product?: UUID | null;
  visibility?: Visibility;
  is_active?: boolean;
  is_archived?: boolean;
  is_default?: boolean;
}

// ---------------------------------------------------------------------------
// Categorías / transacciones / presupuestos
// ---------------------------------------------------------------------------
export type CategoryType = 'income' | 'expense';
export type TransactionType = 'income' | 'expense' | 'transfer';

export interface Category {
  id: UUID;
  name: string;
  icon: string;
  color: string;
  type: CategoryType;
  /** null = es un GRUPO (bucket de presupuesto); con valor = subcategoría. */
  parent: UUID | null;
  /** true cuando `parent` es null. */
  is_group: boolean;
  sort_order: number;
  /** Cantidad de transacciones vivas con esta categoría; la usa el picker
   * de categoría de transacciones para mostrar primero las más usadas. */
  usage_count: number;
  /** Rubro estándar del catálogo de lealtad (opcional) -- ver `LoyaltyCategoryType`.
   * Mapea esta categoría propia a un rubro global para heredar sus tasas. */
  category_type: UUID | null;
  /** Si el sobrante de presupuesto rueda al período siguiente (provisión
   * acumulada). Apagado = lo que sobra se pierde al cerrar el período. */
  rollover_surplus: boolean;
  /** Lo registrado acá se ahorró, no se gastó; su presupuesto es una meta. */
  is_savings: boolean;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

/** Payload de alta/edición de categoría. */
export interface CategoryInput {
  name: string;
  type: CategoryType;
  icon?: string;
  color?: string;
  parent?: UUID | null;
  sort_order?: number;
  category_type?: UUID | null;
  rollover_surplus?: boolean;
  is_savings?: boolean;
}

export type TransactionSource =
  | 'manual'
  | 'email_import'
  | 'recurring'
  | 'installment'
  | 'quick_add'
  | 'excel_import'
  | 'refund';

export interface Transaction {
  id: UUID;
  /** Sólo en el cliente: anotado sin conexión, todavía no llegó al servidor. */
  unsent?: boolean;
  type: TransactionType;
  wallet: UUID;
  /** Solo transferencias: cartera destino. */
  to_wallet: UUID | null;
  /** null en transferencias. */
  category: UUID | null;
  amount: Money;
  currency: string;
  description: string;
  date: ISODate;
  /** El archivo en sí se sube/lee por separado, ver `transactions.receiptUrl`. */
  has_receipt: boolean;
  /** Si false, el gasto no cuenta contra el presupuesto de su categoría. */
  counts_toward_budget: boolean;
  /** Cargo que la tarjeta cobró sola (Pagos Automáticos): algunas tasas de lealtad sólo valen así. */
  is_autopay: boolean;
  /** Comercio con beneficio elegido al registrar el gasto (gana al reconocido en la descripción). */
  merchant: UUID | null;
  source: TransactionSource;
  /** La categoría se adivinó con poca certeza. Se apaga al guardar el movimiento. */
  category_guessed?: boolean;
  is_recurring: boolean;
  /** Gasto que se espera recuperar (reembolso de trabajo, seguro, etc.).
   * Editable -- es sólo un marcador para llevar control, no mueve plata. */
  is_refundable: boolean;
  /** De sólo lectura: hay una transacción de ingreso real que lo reembolsa
   * (ver `transactions.registerRefund` / `refund_transaction_id`). */
  is_refunded: boolean;
  /** Cuánto devolvieron de este gasto: los totales cuentan `amount - refunded_amount`. */
  refunded_amount?: Money;
  /** Sólo poblado en la transacción de ingreso que reembolsa a otra -- el id
   * del gasto original. */
  refund_of: UUID | null;
  /** Sólo poblado en el gasto ya reembolsado -- el id de la transacción de
   * ingreso que lo reembolsó. */
  refund_transaction_id: UUID | null;
  /** Si aparta dinero en un ahorro (`in`) o lo saca (`out`). Con `in`, un
   * `type: 'expense'` no es un gasto de verdad. */
  savings_flow: 'in' | 'out' | null;
  /** Compartido por todas las partes de una transacción dividida; null si no lo está. */
  split_group: UUID | null;
  /** Quién puso el dinero, si se dividió entre personas (ver `shares`); null
   * si no se dividió. Se asigna solo vía `transactions.splitPeople`. */
  paid_by: UUID | null;
  paid_by_name: string | null;
  /** Partes de cada persona, si se dividió entre personas -- ver `TransactionShare`. */
  shares: TransactionShare[];
  /** Etiquetas libres asignadas -- ver `tag_names` en TransactionInput para escribirlas. */
  tags: Tag[];
  /** Puntos/cashback/descuento que generó esta transacción (solo lectura) --
   * ver `apps.loyalty` en el backend. Vacío si la cartera no tiene producto
   * de tarjeta asignado o la categoría no mapea a un rubro. */
  loyalty_earnings: LoyaltyEarningSummary[];
  created_by: number | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

/** Body de `transactions.registerRefund` -- crea la transacción de ingreso
 * real que devuelve la plata de un gasto (ver `Transaction.is_refunded`). */
export interface RegisterRefundInput {
  amount: Money;
  date: ISODate;
  /** Default: la misma cartera del gasto original. */
  wallet?: UUID;
}

/** Una parte al dividir una transacción — ver `transactions.split`. */
export interface TransactionSplitPart {
  category: UUID;
  amount: Money;
  description?: string;
}

/** Alguien con quien se divide una transacción -- ver `transactions.splitPeople`. */
export interface Person {
  id: UUID;
  name: string;
  /** Sólo si es un miembro real del workspace, no alguien externo. */
  member: UUID | null;
  /** true si es el `Person` del usuario autenticado. */
  is_me: boolean;
  created_at: ISODateTime;
}

/** La parte de una persona en una transacción dividida entre varias -- ver
 * `Transaction.shares`. Mientras `is_settled` sea false, `person` le debe
 * `amount` a `Transaction.paid_by`. */
export interface TransactionShare {
  id: UUID;
  person: UUID;
  person_name: string;
  amount: Money;
  is_settled: boolean;
  settled_at: ISODateTime | null;
}

/** Body de `transactions.splitPeople`. */
export interface SplitPeopleInput {
  /** Quién puso el dinero -- si se omite, se usa el `Person` del usuario autenticado. */
  paid_by?: UUID;
  participants: { person: UUID; amount: Money }[];
}

/** Fila de `transactions.balances`: `from_person` le debe `amount` a `to_person`. */
export interface PersonBalance {
  from_person: Person;
  to_person: Person;
  amount: Money;
}

/** Resultado de `transactions.importXlsx` -- "todo lo que se pueda": las
 * filas válidas de la plantilla ya quedaron creadas, `errors` trae las que
 * no se pudieron (con el número de fila de la hoja, no un índice de 0). */
export interface TransactionImportResult {
  created: number;
  errors: { row: number; message: string }[];
  transactions: Transaction[];
}

/**
 * Payload de alta/edición de transacción.
 * - income/expense: `category` requerida; `type` puede omitirse (se deduce).
 * - transfer: `type: 'transfer'` + `to_wallet`; sin categoría.
 */
export interface TransactionInput {
  /** Queda como id del movimiento: enviarlo dos veces no lo repite. */
  client_id?: UUID;
  type?: TransactionType;
  wallet: UUID;
  to_wallet?: UUID | null;
  category?: UUID | null;
  amount: Money;
  date: ISODate;
  description?: string;
  currency?: string;
  counts_toward_budget?: boolean;
  is_autopay?: boolean;
  merchant?: UUID | null;
  is_refundable?: boolean;
  /** Nombres de etiqueta tal como los escribe el usuario -- se reusan las
   * que ya existen (sin distinguir mayúsculas) y se crean las que no.
   * Omitir deja las etiquetas actuales sin cambios al editar. */
  tag_names?: string[];
  /** Descuento sugerido aplicado a mano (botón "aplicar descuento" del
   * formulario): van los dos juntos, o ninguno. `pre_discount_amount` es el
   * monto ANTES del descuento; `amount` de arriba ya va con el descuento
   * puesto. Ver `LoyaltyProgram` (kind=discount). */
  discount_program?: UUID | null;
  pre_discount_amount?: Money | null;
  /** Sólo al registrar a mano una ocurrencia de "Programado" (ver
   * `TransactionPrefill.recurringExpenseId`): avanza `next_due_date` de la
   * regla para que el job automático no la vuelva a crear al día siguiente. */
  recurring_expense?: UUID;
}

/** Destino fijo de un comercio; gana al historial al sugerir. */
export interface MerchantRule {
  id: UUID;
  merchant: string;
  /** Sólo puede faltar si transfiere (`to_wallet`). */
  category: UUID | null;
  category_name: string | null;
  /** Con cartera, el pago se registra como transferencia hacia ella. */
  to_wallet: UUID | null;
  to_wallet_name: string | null;
  /** Condiciones: sólo los pagos con esta cartera, o de este monto exacto. */
  wallet: UUID | null;
  wallet_name: string | null;
  /** Sólo este plástico de `wallet`; con él, `merchant` vacío es cualquier comercio. */
  card_last4: string;
  amount: Money | null;
  /** Los correos con esta regla se registran sin confirmar. */
  auto_confirm: boolean;
  created_at: ISODateTime;
}

export type MerchantRuleInput = Pick<
  MerchantRule,
  'merchant' | 'category' | 'to_wallet' | 'wallet' | 'card_last4' | 'amount' | 'auto_confirm'
>;

/** Etiqueta libre, transversal a la categoría (p. ej. "viaje-cancún"). */
export interface Tag {
  id: UUID;
  name: string;
  created_at: ISODateTime;
}

/** Fila de `tags/summary/`: total acumulado de una etiqueta. */
export interface TagSummary {
  id: UUID;
  name: string;
  income: Money;
  expense: Money;
  count: number;
  first_date: ISODate | null;
  last_date: ISODate | null;
}

export interface CategoryBudget {
  id: UUID;
  category: UUID;
  amount: Money;
  /** La parte de `amount` que se aparta para un pago que no llega todos los períodos. */
  reserved: Money;
  /** Inicio del período (ver `Workspace.budget_period`) -- cualquier fecha
   * dentro del período deseado sirve al escribir, el backend la ajusta al
   * inicio real (ver `CategoryBudgetInput`). */
  period_start: ISODate;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

/** Payload de alta/edición de presupuesto de categoría. `period_start`
 * puede ser cualquier fecha dentro del período deseado -- no hace falta
 * calcular el inicio exacto, el backend la ajusta según `budget_period`. */
export interface CategoryBudgetInput {
  category: UUID;
  amount: Money;
  period_start: ISODate;
}

/** Input de `categoryBudgets.setForward`: fija el monto para ese período y
 * lo propaga a los períodos futuros hasta el primero que ya haya sido
 * personalizado con otro valor (ver docstring del endpoint). */
export type SetForwardBudgetInput = CategoryBudgetInput;

export interface SetForwardBudgetResult extends CategoryBudget {
  /** Cuántos períodos (el editado + los propagados) quedaron con el nuevo monto. */
  periods_touched: number;
}

// ---------------------------------------------------------------------------
// Gastos / ingresos recurrentes
// ---------------------------------------------------------------------------
export type RecurrenceFrequency =
  | 'weekly'
  | 'biweekly'
  | 'every_3_weeks'
  | 'every_4_weeks'
  | 'monthly'
  | 'every_2_months'
  | 'every_3_months'
  | 'every_4_months'
  | 'every_6_months'
  | 'yearly';

export const RECURRENCE_FREQUENCIES: RecurrenceFrequency[] = [
  'weekly',
  'biweekly',
  'every_3_weeks',
  'every_4_weeks',
  'monthly',
  'every_2_months',
  'every_3_months',
  'every_4_months',
  'every_6_months',
  'yearly',
];

export const RECURRENCE_LABEL: Record<RecurrenceFrequency, string> = {
  weekly: 'Cada semana',
  biweekly: 'Cada dos semanas',
  every_3_weeks: 'Cada tres semanas',
  every_4_weeks: 'Cada cuatro semanas',
  monthly: 'Cada mes',
  every_2_months: 'Cada dos meses',
  every_3_months: 'Cada tres meses',
  every_4_months: 'Cada cuatro meses',
  every_6_months: 'Cada seis meses',
  yearly: 'Cada año',
};

export interface RecurringExpense {
  id: UUID;
  type: TransactionType;
  /** Nombre libre ("Netflix", "iCloud+"...); vacío = usar el de la categoría
   * (o "Transferencia a <cartera>" si es una transferencia). */
  name: string;
  /** Requerida en income/expense; null en transfer. */
  category: UUID | null;
  wallet: UUID;
  /** Solo transferencias: cartera destino (p. ej. aporte automático a una
   * cartera de ahorro con meta). */
  to_wallet: UUID | null;
  amount: Money;
  frequency: RecurrenceFrequency;
  next_due_date: ISODate;
  is_active: boolean;
  /** Lo que se le sumó al presupuesto de su categoría por período para ir juntándolo. */
  reserved_amount?: Money;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface RecurringExpenseInput {
  /** Opcional: si se omite y se manda `category`, se deduce de ahí. Requerido
   * (y explícito) para una transferencia. */
  type?: TransactionType;
  name?: string;
  category?: UUID | null;
  wallet: UUID;
  to_wallet?: UUID | null;
  amount: Money;
  frequency: RecurrenceFrequency;
  next_due_date: ISODate;
  is_active?: boolean;
}

// ---------------------------------------------------------------------------
// Compras a plazo (cuotas)
// ---------------------------------------------------------------------------
export interface InstallmentPurchase {
  id: UUID;
  /** Tarjeta donde se generó la compra -- nunca se guarda "desde dónde se
   * paga"; la única Transaction que genera esta compra es siempre un gasto
   * contra esta misma cartera. */
  wallet: UUID;
  category: UUID;
  description: string;
  total_amount: Money;
  installments_total: number;
  start_date: ISODate;
  /** Todos los campos de acá abajo son de solo lectura: se calculan sobre
   * los cortes de facturación de `wallet`, no hay ningún contador que
   * avanzar a mano (ver InstallmentsScreen). */
  installments_paid: number;
  is_completed: boolean;
  /** Monto de la cuota que falta pagar (ceiling; la última es el resto). */
  current_installment_amount: Money;
  /** Suma de las cuotas pendientes. */
  remaining_amount: Money;
  next_due_date: ISODate | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface InstallmentPurchaseInput {
  wallet: UUID;
  category: UUID;
  description: string;
  total_amount: Money;
  installments_total: number;
  start_date: ISODate;
}

// ---------------------------------------------------------------------------
// Programas de lealtad (puntos, cashback, descuento)
// ---------------------------------------------------------------------------
/** Catálogo global (no por workspace): lo lee cualquier usuario, sólo staff
 * lo edita (Django admin). El cliente sólo lo consume para armar el
 * selector Banco -> Producto de una tarjeta. */
export interface Bank {
  id: UUID;
  name: string;
}

/**
 * Rubro estándar del catálogo ("Supermercado", "Gasolina"...) -- OJO, no
 * confundir con `CategoryType` (income/expense) de arriba. Cada `Category`
 * del workspace se mapea a uno de éstos (`Category.category_type`) para
 * heredar las tasas que le correspondan.
 */
export interface LoyaltyCategoryType {
  id: UUID;
  slug: string;
  name: string;
  icon: string;
}

export type LoyaltyKind = 'points' | 'cashback' | 'discount';

export const LOYALTY_KIND_LABEL: Record<LoyaltyKind, string> = {
  points: 'Puntos',
  cashback: 'Cashback',
  discount: 'Descuento',
};

/** Comercio conocido (Súper Selectos, McDonald's…). `aliases` incluye el nombre y
 * es lo que se busca en la descripción del gasto. */
export interface LoyaltyMerchant {
  id: UUID;
  name: string;
  category_type: UUID | null;
  aliases: string[];
}

/** Tasa especial de un programa para un rubro puntual (reemplaza la
 * `default_rate` del programa para ese rubro). */
export interface LoyaltyCategoryRate {
  id: UUID;
  program: UUID;
  /** Un rubro **o** un comercio, nunca los dos. */
  category_type: UUID | null;
  merchant: UUID | null;
  rate: string;
  /** Sólo vale si el gasto es un cargo automático de la tarjeta (`Transaction.is_autopay`). */
  requires_autopay: boolean;
  /** 0 = lunes … 6 = domingo (como `date.weekday()`); `null` = todos los días. */
  weekday: number | null;
}

/**
 * Un mecanismo de recompensa de un `CardProduct`. Un mismo producto puede
 * tener varios a la vez (p. ej. puntos + descuento). `default_rate` es
 * puntos por unidad de moneda (kind=points) o una fracción del monto
 * (kind=cashback/discount, 0.01 = 1%).
 */
export interface LoyaltyProgram {
  id: UUID;
  card_product: UUID;
  kind: LoyaltyKind;
  name: string;
  default_rate: string;
  /** Sólo puntos: valor de canje estimado por punto -- referencia, no afecta cálculos reales. */
  point_value: string | null;
  /** Sólo las compras de este monto o más ganan ("cashback a partir de $10"); `null` = cualquier monto. */
  min_amount: string | null;
  is_active: boolean;
  category_rates: LoyaltyCategoryRate[];
}

/** Producto de tarjeta de un banco (p. ej. "Banco X — Visa Signature"). */
export interface CardProduct {
  id: UUID;
  bank: UUID;
  bank_name: string;
  name: string;
  network: 'visa' | 'mastercard' | 'amex' | 'other';
  programs: LoyaltyProgram[];
}

/** Lo que generó una transacción según un programa -- ver `Transaction.loyalty_earnings`. */
export interface LoyaltyEarningSummary {
  kind: LoyaltyKind;
  program: UUID;
  program_name: string;
  points: string | null;
  amount: string | null;
  /** Sólo descuento: el monto antes de aplicarlo. */
  original_amount: string | null;
  /** Sólo descuento: `original_amount - amount` de la transacción. */
  saved_amount: string | null;
}

/** Fila de `loyalty-earnings/summary/`: saldo de puntos por cartera + programa. */
export interface LoyaltyPointsBalance {
  wallet: UUID;
  wallet_name: string;
  program: UUID;
  program_name: string;
  points: string;
  estimated_value: string | null;
}

/** Fila de `loyalty-earnings/summary/`: cashback ganado / descuento ahorrado
 * por cartera, en el período consultado. */
export interface LoyaltyPeriodTotal {
  wallet: UUID;
  wallet_name: string;
  cashback_earned: string;
  discount_saved: string;
}

/** Un programa de puntos o cashback de una tarjeta, con su saldo. `unit` es `points`
 * (puntos, millas…) o `currency` (cashback, en la moneda de la cartera). */
export interface LoyaltyProgramBalance {
  program: UUID;
  name: string;
  kind: 'points' | 'cashback';
  unit: 'points' | 'currency';
  is_active: boolean;
  earned: string;
  /** Suma de los ajustes manuales (con signo). */
  adjusted: string;
  redeemed: string;
  /** `earned + adjusted - redeemed`: lo que se puede canjear hoy. */
  available: string;
  point_value: string | null;
  /** Valor en dinero de lo disponible (los puntos sin valor de canje: `null`). */
  estimated_value: string | null;
  min_amount: string | null;
}

/** Una tarjeta con recompensas y todo lo suyo, por separado de las demás. */
export interface LoyaltyWalletBalance {
  wallet: UUID;
  wallet_name: string;
  currency: string;
  bank: UUID;
  bank_name: string;
  product_name: string;
  programs: LoyaltyProgramBalance[];
  discount_saved: string;
  total_value: string;
}

export interface LoyaltySummary {
  wallets: LoyaltyWalletBalance[];
  points_balances: LoyaltyPointsBalance[];
  period_totals: LoyaltyPeriodTotal[];
}

/** Un canje o un ajuste del libro de recompensas. `delta` es el efecto sobre el
 * disponible: negativo al canjear, con signo al ajustar. */
export interface LoyaltyMovement {
  id: UUID;
  wallet: UUID;
  program: UUID;
  program_name: string;
  kind: 'redeem' | 'adjust';
  delta: string;
  /** Sólo canjes: lo que valió en dinero. */
  cash_value: string | null;
  date: ISODate;
  note: string;
  /** El ingreso que se registró al depositar el canje en una cartera. */
  deposit_transaction: UUID | null;
  created_at: ISODateTime;
}

export interface LoyaltyMovementInput {
  wallet: UUID;
  program: UUID;
  kind: 'redeem' | 'adjust';
  /** Canje: lo que se canjea (positivo). Ajuste: con signo. Puntos, o dinero si es cashback. */
  quantity: string;
  date?: ISODate;
  note?: string;
  cash_value?: string | null;
  deposit_wallet?: UUID | null;
}

/** Fila de `GET /loyalty-earnings/`: lo que ganó (o ahorró) una compra. */
export interface LoyaltyEarningRow extends LoyaltyEarningSummary {
  id: UUID;
  transaction: UUID;
  transaction_description: string;
  transaction_date: ISODate;
  wallet: UUID;
  kind: LoyaltyKind;
}

export interface MonthlySnapshot {
  id: UUID;
  month: number;
  year: number;
  total_net_worth: Money;
  total_income: Money;
  total_expenses: Money;
  created_at: ISODateTime;
}

// ---------------------------------------------------------------------------
// Importación bancaria por correo (bandeja de revisión)
// ---------------------------------------------------------------------------
export type EmailImportStatus = 'pending' | 'confirmed' | 'rejected' | 'failed' | 'auto_handled';

/** Catálogo de bancos soportados por el importador -- para el selector de "banco" al crear una cartera. */
export interface BankEmailSchema {
  id: UUID;
  bank_name: string;
  sender_pattern: string;
  parser_version: string;
  is_active: boolean;
}

export interface EmailImportLog {
  id: UUID;
  status: EmailImportStatus;
  bank_schema: UUID | null;
  bank_name: string | null;
  wallet: UUID | null;
  raw_email_subject: string;
  extracted_amount: Money | null;
  /** Vacía = la de la cartera. */
  extracted_currency?: string;
  extracted_merchant: string;
  extracted_date: ISODate | null;
  /** Con cuál de los plásticos se pagó; vacío si el correo no lo dice. */
  extracted_last4?: string;
  /** Se registró sola por una regla: se puede deshacer. */
  auto_registered?: boolean;
  resulting_transaction: UUID | null;
  error_message: string;
  /** Adivinada por comercio (categoría más usada antes en ese comercio); null si no hay historial. */
  suggested_category: UUID | null;
  suggested_category_name: string | null;
  suggested_by: 'rule' | 'history' | null;
  /** Una regla dice que no es un gasto sino una transferencia (`suggested_category` va en null). */
  suggested_transfer?: {
    to_wallet: UUID;
    to_wallet_name: string;
    category: UUID | null;
    category_name: string | null;
  } | null;
  /** Por qué no se puede confirmar junto con otras; `null` = lista (si está pendiente). */
  needs_review: 'data' | 'wallet' | 'currency' | 'category' | 'duplicate' | null;
  created_at: ISODateTime;
}

/** Lo mismo que registrar un movimiento a mano, más lo propio de confirmar. */
export interface ConfirmEmailImportInput extends TransactionInput {
  /** Guardarla aunque ya haya una igual. */
  allow_duplicate?: boolean;
  /** Crea (o cambia) la regla «este comercio siempre va a» esta categoría o cartera. */
  rule_merchant?: string;
  /** La regla vale sólo para pagos de este mismo monto, o con esta misma cartera. */
  rule_same_amount?: boolean;
  rule_same_wallet?: boolean;
  /** O sólo con el mismo plástico; ahí `rule_merchant` vacío es cualquier comercio. */
  rule_same_card?: boolean;
  /** Los siguientes correos con esta regla se registran sin confirmar. */
  rule_auto_confirm?: boolean;
}

export interface ConfirmManyItem {
  id: UUID;
  category: UUID | null;
  to_wallet?: UUID;
}

export interface ConfirmManyResult {
  confirmed: UUID[];
  skipped: UUID[];
}

// ---------------------------------------------------------------------------
// Reportes (agregaciones, solo lectura, workspace del header)
// ---------------------------------------------------------------------------
export interface NetWorthBreakdown {
  net: Money;
  by_purpose: Record<WalletPurpose, Money>;
  /** Moneda en la que ya vienen convertidos `net`/`by_purpose`. */
  base_currency: string;
}

export interface BudgetRow {
  category: UUID;
  category_name: string | null;
  budgeted: Money;
  spent: Money;
  remaining: Money;
  provision: Money;
  /** Meta de ahorro: `spent` es lo apartado, y pasarse es bueno. */
  is_savings: boolean;
}

/** Fila agregada por grupo de presupuesto (categoría sin padre). */
export interface BudgetGroup {
  /** null cuando el grupo es una categoría suelta sin subcategorías. */
  group: UUID | null;
  group_name: string;
  is_savings: boolean;
  budgeted: Money;
  provision: Money;
  spent: Money;
  remaining: Money;
  rows: BudgetRow[];
}

export interface BudgetTotals {
  budgeted: Money;
  /** Lo acumulado de períodos anteriores; `remaining` ya lo incluye. */
  provision: Money;
  spent: Money;
  remaining: Money;
}

/** Pasa presupuesto de una categoría a otra, sólo en el período. */
export interface CoverBudgetInput {
  from_category: UUID;
  to_category: UUID;
  amount: Money;
  period_start: ISODate;
}

export interface BudgetReport {
  period_start: ISODate;
  period_end: ISODate;
  base_currency: string;
  rows: BudgetRow[];
  groups: BudgetGroup[];
  /** Sólo gasto; las metas de ahorro van en `savings`. */
  totals: BudgetTotals;
  savings: BudgetTotals;
  /** Gastado en el período pero marcado «fuera de presupuesto». */
  off_budget: Money;
}

// ---------------------------------------------------------------------------
// Programado (recurrentes, cuotas, pago de tarjeta y vencimiento de deuda
// próximos, sin materializar)
// ---------------------------------------------------------------------------
export type ScheduledKind = 'recurring' | 'installment' | 'card_payment' | 'debt_due';

export interface ScheduledItem {
  date: ISODate;
  kind: ScheduledKind;
  /** Un `kind: 'recurring'` puede ser income/expense/transfer (viene del
   * `RecurringExpense` de origen); los otros 3 `kind` siempre son "expense"
   * (nunca hay un pago de tarjeta o vencimiento de deuda que entre plata). */
  type: TransactionType;
  /** id del RecurringExpense/InstallmentPurchase/Wallet de origen (para
   * card_payment y debt_due, la cartera misma). */
  source_id: UUID;
  description: string;
  amount: Money;
  category: UUID | null;
  category_name: string | null;
  wallet: UUID;
  wallet_name: string;
  /** Sólo un recurrente de tipo transferencia (aporte automático a otra
   * cartera, p. ej. una meta de ahorro) los trae. */
  to_wallet: UUID | null;
  to_wallet_name: string | null;
}

export interface CashflowPoint {
  year: number;
  month: number;
  income: Money;
  expenses: Money;
  net: Money;
  /** Lo apartado menos lo retirado; no está en `income` ni en `expenses`. */
  savings: Money;
}

export interface SpendRow {
  category: UUID;
  category_name: string | null;
  spent: Money;
}

export interface DashboardSummary {
  month: CashflowPoint;
  net_worth: Money;
  base_currency: string;
  pending_email_imports: number;
  top_expense_categories: SpendRow[];
}

export interface CategoryTrend {
  category: UUID;
  category_name: string | null;
  /** Un monto por mes, mismo orden que `months` de la respuesta. */
  amounts: Money[];
  /** Mes en curso vs. el anterior -- puede ser negativo (bajó). */
  change: Money;
  change_pct: number | null;
}

export interface CategoryTrendsResponse {
  months: { year: number; month: number }[];
  /** Ordenadas: la que más creció primero. */
  categories: CategoryTrend[];
}

/** Candidata a recurrente detectada en el historial -- ver `recurring-expenses/suggestions/`. */
export interface RecurringSuggestion {
  type: 'income' | 'expense';
  category: UUID;
  category_name: string;
  wallet: UUID;
  wallet_name: string;
  /** Comercio o descripción que se repite ("Netflix"); vacío si el patrón
   * sólo se ve por categoría + cartera. */
  name: string;
  suggested_amount: Money;
  occurrences: number;
  last_date: ISODate;
  suggested_next_due_date: ISODate;
}

/** Gasto del mes por miembro -- `reports/members/`. `user` null = "Sin asignar". */
export interface MemberSpendingRow {
  user: number | null;
  name: string;
  spent: Money;
  count: number;
  share_pct: number;
}

export interface MemberSpending {
  year: number;
  month: number;
  base_currency: string;
  total: Money;
  members: MemberSpendingRow[];
}

/** "¿Me alcanza?" -- `reports/can-afford/`. */
export interface CanAfford {
  amount: Money;
  base_currency: string;
  period_start: ISODate;
  period_end: ISODate;
  days_left: number;
  /** "budget": contra el presupuesto del período; "cashflow": sin presupuesto,
   * contra ingresos menos gastos del mes. */
  basis: 'budget' | 'cashflow';
  /** Recurrentes y cuotas que faltan hasta fin de período. */
  committed: Money;
  available_before: Money;
  available_after: Money;
  category: {
    category: UUID;
    category_name: string;
    budgeted: Money;
    spent: Money;
    remaining_before: Money;
    remaining_after: Money;
    has_budget: boolean;
  } | null;
  verdict: 'ok' | 'tight' | 'over';
}

/** Aportes por miembro a una cartera de ahorro -- `wallets/{id}/contributions/`. */
export interface GoalContributions {
  opening_balance: Money;
  total_contributed: Money;
  goal_amount: Money | null;
  members: {
    user: number | null;
    name: string;
    contributed: Money;
    withdrawn: Money;
    net: Money;
    share_pct: number;
  }[];
}

/** Proyección de una meta de ahorro -- ver `wallets/{id}/projection/`. */
export interface GoalProjection {
  remaining: Money;
  monthly_rate: Money | null;
  months_to_goal: number | null;
  projected_date: ISODate | null;
  on_track: boolean | null;
}

/** Cómo cierra el mes a este ritmo -- `reports/forecast/`. */
export interface MonthForecast {
  base_currency: string;
  month_end: ISODate;
  /** Contando hoy. */
  days_left: number;
  /** Carteras de gasto menos lo que se debe en tarjetas (sin cuotas por vencer). */
  available: Money;
  income: Money;
  bills: Money;
  savings: Money;
  /** `null` (y también `everyday` y `closing`) sin una semana de historial. */
  daily_pace: Money | null;
  everyday: Money | null;
  unusual_count: number;
  closing: Money | null;
  safe_daily: Money;
  safe_daily_basis: 'balance' | 'budget';
}

export interface ReviewItem {
  category: UUID;
  category_name: string | null;
  amount: Money;
}

export interface BudgetSuggestion {
  category: UUID;
  category_name: string | null;
  current: Money;
  average: Money;
  suggested: Money;
}

/** Cierre guiado de un período -- `reports/period-review/`. */
export interface PeriodReview {
  period_start: ISODate;
  period_end: ISODate;
  /** El período al que se le aplican las sugerencias. */
  next_start: ISODate;
  is_closed: boolean;
  periods_compared: number;
  base_currency: string;
  income: Money;
  expenses: Money;
  savings: Money;
  net: Money;
  previous_expenses: Money | null;
  budget: BudgetTotals;
  /** `times`: en cuántos de los períodos comparados se pasó. */
  over: (ReviewItem & { times: number })[];
  surplus: ReviewItem[];
  surplus_total: Money;
  /** Lo que sigue acumulado y se puede pasar a ahorro. */
  movable: ReviewItem[];
  movable_total: Money;
  rollover_surplus: boolean;
  suggestions: BudgetSuggestion[];
}

export interface FixedCost {
  id: UUID;
  name: string;
  category: UUID | null;
  category_name: string | null;
  amount: Money;
  frequency: RecurrenceFrequency;
  next_due_date: ISODate;
  monthly: Money;
  yearly: Money;
  /** Cuánto apartar por período; null si ya se paga así de seguido. */
  reserve: Money | null;
  /** Empezando hoy, lo que faltaría la primera vez que se pague. */
  first_shortfall: Money | null;
  is_reserved: boolean;
}

export interface PriceIncrease {
  key: string;
  name: string;
  currency: string;
  old_amount: Money;
  new_amount: Money;
  date: ISODate;
  transaction: UUID;
  recurring: UUID | null;
}

/** Pagos fijos llevados a su costo por mes y por año -- `reports/fixed-costs/`. */
export interface FixedCosts {
  base_currency: string;
  budget_period: BudgetPeriod;
  monthly: Money;
  yearly: Money;
  items: FixedCost[];
  price_increases: PriceIncrease[];
}

export interface DebtItem {
  wallet: UUID;
  name: string;
  balance: Money;
  interest_rate: Money | null;
  minimum: Money;
  minimum_estimated: boolean;
}

export interface Payoff {
  /** null: con ese pago no se termina nunca. */
  months: number | null;
  interest: Money | null;
  order: { wallet: UUID; name: string; month: number }[];
}

/** En qué orden pagar las deudas -- `reports/debt-plan/`. */
export interface DebtPlan {
  base_currency: string;
  debts: DebtItem[];
  total: Money;
  minimums: Money;
  extra: Money;
  missing_rate: boolean;
  minimums_only: Payoff | null;
  /** Primero la tasa más alta: la que menos intereses cuesta. */
  avalanche: Payoff | null;
  /** Primero la deuda más chica: la que antes se termina. */
  snowball: Payoff | null;
}

/** `reports/emergency-fund/`. */
export interface EmergencyFund {
  base_currency: string;
  months_averaged: number;
  /** null sin un mes cerrado de historial. */
  monthly_expenses: Money | null;
  wallets: { id: UUID; name: string; balance: Money; is_emergency_fund: boolean }[];
}

export type DebtStrategy = 'avalanche' | 'snowball';

/** El plan de deudas que se está siguiendo -- `reports/debt-plan/active/`. */
export interface ActiveDebtPlan {
  strategy: DebtStrategy;
  extra: Money;
  started_on: ISODate;
  ends_on: ISODate;
  starting_total: Money;
  actual_total: Money;
  /** Lo que se debería al terminar el último mes cumplido. */
  expected_total: Money;
  difference: Money;
  status: 'on_track' | 'ahead' | 'behind' | 'done';
  /** El pago extra programado. */
  recurring: UUID | null;
  target: { wallet: UUID; name: string } | null;
  /** Se terminó la deuda a la que iba lo extra. */
  needs_retarget: boolean;
}

export interface CashEvent {
  date: ISODate;
  kind: ScheduledItem['kind'];
  description: string;
  /** Negativo si sale. */
  amount: Money;
  /** El próximo pago de una tarjeta que todavía no corta. */
  estimated: boolean;
}

export interface DailyPoint {
  date: ISODate;
  balance: Money;
  events: CashEvent[];
}

/** Los próximos 30 días en las cuentas de gasto -- `reports/daily-balance/`. */
export interface DailyBalance {
  base_currency: string;
  start_balance: Money;
  /** null sin una semana de historial. */
  daily_pace: Money | null;
  days: DailyPoint[];
  lowest: DailyPoint;
  first_negative: ISODate | null;
  next_income: CashEvent | null;
}

/** Cómo repartir un ingreso -- `reports/split-income/`. */
export interface SplitIncome {
  base_currency: string;
  amount: Money;
  /** Hasta cuándo tiene que alcanzar. */
  until: ISODate;
  days: number;
  next_income: ISODate | null;
  bills: CashEvent[];
  bills_total: Money;
  shortfall: Money;
  transfers: { wallet: UUID; name: string; kind: 'debt' | 'savings'; amount: Money; wanted: Money }[];
  free: Money;
}

export interface ProvisionChange {
  category: UUID;
  category_name: string;
  current: Money;
  recalculated: Money;
}

/** El año en números -- `reports/year-review/`. */
export interface YearReview {
  year: number;
  until: ISODate;
  is_closed: boolean;
  base_currency: string;
  income: Money;
  expenses: Money;
  savings: Money;
  net: Money;
  /** El mismo tramo del año anterior; null si no hay gastos de entonces. */
  previous_expenses: Money | null;
  transactions: number;
  months: CashflowPoint[];
  best_month: number | null;
  priciest_month: number | null;
  categories: SpendRow[];
  biggest: { id: UUID; name: string; date: ISODate; amount: Money }[];
}

/** Cuánto apartar este mes para una cartera de ahorro -- `reports/savings-plan/`. */
export interface SavingsPlan {
  wallet: UUID;
  name: string;
  currency: string;
  goal_amount: Money;
  goal_date: ISODate | null;
  balance: Money;
  status: 'active' | 'reached' | 'overdue' | 'no_plan';
  basis: 'date' | 'contribution' | null;
  months_left: number | null;
  /** Sólo con `status: 'active'`. */
  monthly: Money | null;
  contributed: Money;
  pending: Money | null;
}

/** Compra a plazo con cuotas que todavía no vencen. */
export interface StatementInstallmentLine {
  id: UUID;
  description: string;
  installments_pending: number;
  installments_total: number;
  amount_pending: Money;
  /** La cuota que entra en el próximo corte. */
  next_installment_amount: Money;
  next_installment_cutoff: ISODate;
}

/** Saldo de una tarjeta de crédito a una fecha -- ver `wallets/{id}/statement/`. */
export interface CreditCardStatement {
  cutoff_date: ISODate;
  next_cutoff_date: ISODate;
  payment_due_date: ISODate | null;
  /** Límite de la tarjeta (null si no está configurado). */
  credit_limit: Money | null;
  /** Disponible = límite + saldo (null sin límite). */
  available: Money | null;
  /** Saldo usado = límite - disponible = -(saldo de la tarjeta a la fecha). */
  used: Money;
  /** Capital de compras a plazo cuyas cuotas aún no vencen (se resta). */
  installments_not_due: Money;
  /** «Pagar todo»: el estado + lo comprado después del corte, sin las cuotas
   * a plazo que todavía no vencen. Nunca negativo. */
  payoff_today: Money;
  /** Igual que `payoff_today` pero con signo (compatibilidad). NO es el saldo del estado. */
  total_due: Money;
  installment_lines: StatementInstallmentLine[];
}

export type StatementCycleStatus =
  | 'paid'
  | 'paid_late'
  | 'minimum_paid'
  | 'pending'
  | 'overdue'
  | 'nothing_due';

/** En qué momento del ciclo está una tarjeta -- decide la frase de «¿cuánto pago hoy?». */
export type PaymentPhase = 'due' | 'overdue' | 'financed' | 'paid' | 'nothing_due';

/** «¿Cuánto pago hoy?» de una tarjeta -- ver `services.payment_guidance`. */
export interface PaymentGuidance {
  phase: PaymentPhase;
  status: StatementCycleStatus;
  /** Lo que falta del último estado: pagarlo evita intereses. */
  amount: Money;
  /** Total del estado del último corte. */
  statement_balance: Money;
  minimum_remaining: Money | null;
  cutoff_date: ISODate;
  due_date: ISODate | null;
  /** Días a la fecha límite (negativo si ya pasó). */
  days_left: number | null;
  next_cutoff_date: ISODate;
  /** Lo que ya va al próximo estado (no se paga ahora). */
  next_statement_so_far: Money;
  /** «Pagar todo» sin cuotas a plazo futuras. */
  payoff_today: Money;
}

/** Un estado de cuenta por corte, como lo imprime el banco -- ver
 * `wallets/{id}/statement-cycles/` y `apps.accounts.services.statement_cycle`:
 * saldo anterior + compras + cuotas del ciclo - pagos (+ ajustes) = saldo al corte. */
export interface StatementCycle {
  period_start: ISODate;
  cutoff_date: ISODate;
  payment_due_date: ISODate | null;
  previous_balance: Money;
  /** Compras y cargos del ciclo, sin el total de las compras a plazo. */
  purchases: Money;
  installments_charged: Money;
  /** Pagos DENTRO del ciclo (los del ciclo anterior). */
  payments: Money;
  /** 0 salvo casos raros -- lo que hace cuadrar con el saldo real. */
  adjustments: Money;
  /** Total del estado: pagándolo antes de la fecha límite no hay intereses. */
  statement_balance: Money;
  minimum_payment: Money | null;
  /** Pagos DESPUÉS del corte y antes del siguiente (cuentan aunque sean tardíos). */
  paid_since_cutoff: Money;
  /** La parte de esos pagos hecha hasta la fecha límite. */
  paid_on_time: Money;
  remaining: Money;
  minimum_remaining: Money | null;
  status: StatementCycleStatus;
  /** Interés de un mes pagando sólo el mínimo (null sin tasa o sin mínimo). */
  interest_if_minimum: Money | null;
  /** Interés de un mes sobre lo que falta hoy (null sin tasa). */
  interest_if_unpaid: Money | null;
}

/** Lo que ya va al próximo estado (compras desde el último corte). */
export interface UnbilledActivity {
  since: ISODate;
  next_cutoff_date: ISODate;
  purchases: Money;
  installments_next: Money;
  total: Money;
}

export interface StatementCycles {
  cycles: StatementCycle[];
  unbilled: UnbilledActivity;
  guidance: PaymentGuidance;
}

export type ReconcileReason = 'pending_import' | 'extra' | 'reversed' | 'other_wallet';

/** Un movimiento que puede explicar por qué el saldo no cuadra. */
export interface ReconcileCandidate {
  reason: ReconcileReason;
  /** Del movimiento, o de la importación en `pending_import`. */
  id: UUID;
  description: string;
  date: ISODate | null;
  amount: Money;
  type: TransactionType;
  wallet_name: string;
  /** Explica la diferencia entera. */
  exact: boolean;
}

/** `wallets/{id}/reconcile/`: lo registrado contra el saldo del banco. */
export interface Reconciliation {
  /** Saldo registrado hasta hoy (lo fechado después no cuenta). */
  recorded: Money;
  /** Lo que hay que sumarle a lo registrado para llegar al del banco. */
  difference: Money;
  /** Compras a plazo que todavía no vencen y ya están en lo registrado. */
  installments_not_due: Money;
  candidates: ReconcileCandidate[];
}

/** Cuánto salió de una cartera con cada plástico -- `wallets/{id}/card-spending/`. */
export interface WalletCardSpending {
  cards: { last4: string; label: string; total: Money; count: number }[];
  /** Lo que salió sin que un correo del banco diga con cuál se pagó. */
  unknown: { total: Money; count: number };
}

/** Extracto de una cartera entre dos fechas -- `wallets/{id}/period-summary/`. */
export interface WalletPeriodSummary {
  date_after: ISODate;
  date_before: ISODate;
  opening_balance: Money;
  /** Ingresos + transferencias entrantes. */
  inflows: Money;
  /** Gastos + transferencias salientes. */
  outflows: Money;
  closing_balance: Money;
  count: number;
  previous: { date_after: ISODate; date_before: ISODate; inflows: Money; outflows: Money };
}

/** `transactions/breakdown/`: cantidad + ingresos/gastos por categoría de lo
 * que cumple los filtros de la lista. */
export interface TransactionBreakdown {
  count: number;
  categories: {
    category: UUID | null;
    currency: string;
    income: Money;
    expenses: Money;
    savings: Money;
    count: number;
  }[];
}

/** Fila del resumen `wallets/statements/` (todas las tarjetas del workspace). */
export interface CreditCardStatementSummary extends CreditCardStatement {
  /** Del ÚLTIMO corte (ver `StatementCycle`): lo que de verdad hay que pagar ahora. */
  statement_balance: Money;
  remaining: Money;
  minimum_remaining: Money | null;
  minimum_payment: Money | null;
  status: StatementCycleStatus;
  guidance: PaymentGuidance;
  wallet_id: UUID;
  wallet_name: string;
  currency: string;
  card_last4: string | null;
}

/** Reporte de interés estimado a ganar en un mes -- ver
 * `wallets/{id}/interest-projection/?year=&month=`. Saldo diario ponderado:
 * cada día usa el saldo real hasta ese punto y compone según
 * `compounding`; los días futuros del mes en curso asumen que el saldo se
 * mantiene igual al último conocido (`is_partial_month`). */
export interface SavingsInterestProjection {
  opening_balance: Money;
  closing_balance: Money;
  annual_rate_pct: string;
  compounding: SavingsInterestCompounding;
  estimated_interest: Money;
  is_partial_month: boolean;
}

/**
 * Respaldo completo de un workspace (`workspaces/{id}/backup/`): carteras,
 * categorías, etiquetas, presupuestos, recurrentes, compras a plazo y
 * transacciones. El cliente nunca interpreta su contenido campo por campo
 * -- solo lo descarga como JSON y, más adelante, lo vuelve a mandar tal
 * cual a `workspaces/{id}/restore/`.
 */
export type WorkspaceBackup = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Pagos y suscripciones (apps.billing) -- ver GET /plans/, /billing/me/
// ---------------------------------------------------------------------------
export type BillingPeriod = 'monthly' | 'annual' | 'lifetime';

export interface PlanPrice {
  id: UUID;
  billing_period: BillingPeriod;
  /** A diferencia de `Money`, viaja como número (no es un DecimalField). */
  amount: number;
  currency: string;
  is_active: boolean;
}

/**
 * Un plan tal como lo ve el cliente: límites (`null` = ilimitado) + un mapa
 * de features a medida. Nunca hardcodees el precio ni los límites -- vienen
 * de acá para poder ajustarlos sin subir versión nueva a las stores.
 */
export interface Plan {
  id: UUID;
  code: string;
  name: string;
  description: string;
  /** El plan que recibe cualquiera sin suscripción vigente (el gratis). Para
   * distinguirlo del resto sin hardcodear un `code` -- puede haber más de un
   * plan pago (p. ej. Plus y Pro). */
  is_default: boolean;
  /** Días de prueba gratis de este plan sin pasar por el proveedor de pago
   * (ver `useStartTrial`). `null` o `0` = no ofrece prueba. */
  trial_days: number | null;
  max_workspaces_owned: number | null;
  max_members_per_workspace: number | null;
  max_active_recurring: number | null;
  /** Casi todo son flags (`true`/`false`), pero las cuotas de IA
   * (`ai_*_per_month`) son un número por mes, y `null` = ilimitado. */
  features: Record<string, boolean | number | null>;
  prices: PlanPrice[];
}

export type SubscriptionStatus = 'pending' | 'active' | 'past_due' | 'canceled' | 'expired';

export interface Subscription {
  id: UUID;
  plan: Plan;
  billing_period: BillingPeriod | null;
  status: SubscriptionStatus;
  provider: string;
  /** Otorgada por un período de prueba (`POST /billing/trial/`), no por
   * pago ni código de invitación. */
  is_trial: boolean;
  current_period_end: ISODateTime | null;
  canceled_at: ISODateTime | null;
  created_at: ISODateTime;
}

/** `GET /billing/me/` -- el plan efectivo del usuario autenticado + su
 * suscripción vigente, si tiene una. */
export interface MyPlan {
  plan: Plan | null;
  subscription: Subscription | null;
  /** Valor sin usar del plan pago actual (moneda del precio): al cambiar de
   * plan se suma como tiempo extra (mensual/anual) o se descuenta del precio
   * (de por vida). `0` sin plan pago, o en uno gratis/manual/de prueba. */
  proration_credit?: number;
}

export interface CheckoutResult {
  checkout_url: string;
  subscription_id: UUID;
}

// ---------------------------------------------------------------------------
// Soporte (reportar errores, consultas, sugerencias)
// ---------------------------------------------------------------------------
export type SupportTicketType = 'bug' | 'query' | 'suggestion';
export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved';

/** Un mensaje del hilo de un ticket -- del usuario o de soporte (ver `is_staff_reply`). */
export interface SupportTicketMessage {
  id: UUID;
  body: string;
  is_staff_reply: boolean;
  author_name: string | null;
  created_at: ISODateTime;
}

export interface SupportTicket {
  id: UUID;
  type: SupportTicketType;
  subject: string;
  /** El reporte original -- inmutable; las respuestas van en `messages`. */
  message: string;
  status: SupportTicketStatus;
  app_version: string;
  platform: string;
  messages: SupportTicketMessage[];
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface SupportTicketInput {
  type: SupportTicketType;
  subject: string;
  message: string;
  app_version?: string;
  platform?: string;
}

// ---------------------------------------------------------------------------
// Gamificación (racha de días sin gasto, fines de semana sin gastos, badges)
// ---------------------------------------------------------------------------
export interface BadgeStatus {
  code: string;
  name: string;
  description: string;
  icon: string;
  earned: boolean;
}

/** `ws/{id}/gamification/summary` -- ver `GET gamification/summary/`. De
 * paso otorga cualquier badge nuevo que ya se haya ganado. */
export interface GamificationSummary {
  current_streak: number;
  longest_streak: number;
  no_spend_weekends: number;
  /** % de ahorro del mes en curso; `null` sin ingresos ese mes. */
  monthly_savings_pct: string | null;
  badges: BadgeStatus[];
}

// ---------------------------------------------------------------------------
// Errores DRF
// ---------------------------------------------------------------------------
/** Forma típica de un 400 de DRF: `{ campo: ["mensaje"], ... }` o `{ detail: "..." }`. */
export type DRFErrorBody =
  | { detail: string }
  | Record<string, string[] | string>;

// ---------------------------------------------------------------------------
// IA (Gemini)
// ---------------------------------------------------------------------------
/** Operaciones de IA que gastan cuota. El resumen mensual lo dispara el
 * servidor y no consume la del usuario, así que no aparece acá. */
export type AIOperation = 'receipt' | 'parse' | 'chat' | 'statement';

export interface AIQuota {
  /** Tope del mes; `null` = sin tope. */
  limit: number | null;
  used: number;
  /** `null` cuando no hay tope. */
  remaining: number | null;
}

/** `GET ai/status/` — ver `apps/ai/api.py`. */
export interface AIStatus {
  /** `false` = esta instalación no tiene `GEMINI_API_KEY`: hay que esconder
   * todo lo de IA en vez de mostrarlo y que falle al tocarlo. */
  enabled: boolean;
  quotas: Record<AIOperation, AIQuota>;
  /** Cuándo vuelven a cero los contadores (día 1 del mes que viene). */
  resets_at: string;
}

/** `GET module-flags/` — ver `apps/common/api.py`. Interruptor manual por
 * módulo, aparte de Pro: `disabled[key]` presente = ese módulo está apagado
 * a mano desde el admin ahora mismo, con el mensaje a mostrar. Una clave
 * ausente está habilitada. */
export interface ModuleFlagsStatus {
  disabled: Record<string, string>;
}

/** Un renglón del detalle del recibo, cuando el ticket lo trae. */
export interface ReceiptItem {
  description: string;
  quantity: string | null;
  amount: string | null;
}

/** Transacción ya registrada que se parece a la del recibo. */
export interface PossibleDuplicate {
  id: string;
  date: ISODate;
  amount: string;
  description: string;
}

export type ConfidenceLevel = 'high' | 'medium' | 'low';

/**
 * `POST ai/receipt/` — lo que la IA leyó de un recibo. Es una **candidata**:
 * todos los campos son editables y nada se guarda hasta que el usuario
 * confirma. Ver `apps/ai/receipts.py`.
 */
export interface ReceiptCandidate {
  /** `null` cuando no se pudo leer: el usuario lo llena. */
  amount: string | null;
  tax_amount: string | null;
  /** Lo que dice el recibo. La moneda real sale de la cartera. */
  currency: string | null;
  date: ISODate;
  merchant: string;
  description: string;
  category: string | null;
  /** `history` = cómo categorizaste ese comercio antes (se intenta primero),
   * `ai` = sugerencia del modelo, `null` = no se resolvió. */
  category_source: 'history' | 'ai' | null;
  items: ReceiptItem[];
  /** Por campo (`amount`, `date`, `merchant`). `low` = marcalo para que el
   * usuario lo revise antes de guardar. */
  confidence: Record<string, ConfidenceLevel>;
  possible_duplicates: PossibleDuplicate[];
}

/**
 * `POST ai/statement/` -- un estado de cuenta leído. Igual que `ReceiptCandidate`:
 * nada está guardado, todo es editable y lo que no se leyó viene vacío con
 * confianza `low`. Ver `apps/ai/statements.py`.
 */
export interface StatementWalletCandidate {
  kind: 'credit' | 'bank';
  purpose: 'debt' | 'spending';
  name: string;
  /** Nombre leído; hay que cruzarlo con el catálogo de bancos. */
  bank: string | null;
  card_last4: string | null;
  currency: string;
  credit_limit: Money | null;
  billing_cycle_day: number | null;
  payment_due_day: number | null;
  minimum_payment: Money | null;
  interest_rate: string | null;
  /** Lo que se debe al corte (tarjeta) o lo que hay (cuenta). */
  closing_balance: Money | null;
}

export interface StatementTransactionCandidate {
  date: ISODate;
  description: string;
  amount: Money;
  type: 'income' | 'expense';
  category: UUID | null;
  possible_duplicates: PossibleDuplicate[];
}

export interface StatementCandidate {
  statement_kind: 'credit_card' | 'bank_account' | 'other';
  period_start: ISODate | null;
  period_end: ISODate | null;
  payment_due_date: ISODate | null;
  wallet: StatementWalletCandidate;
  transactions: StatementTransactionCandidate[];
  confidence: Record<string, ConfidenceLevel>;
}

/**
 * `POST ai/parse/` — lo que la IA entendió de una frase suelta. Mismo contrato
 * que `ReceiptCandidate` (editable, con confianza por campo, nada guardado),
 * más el tipo y la cartera: una frase puede nombrar las dos cosas y un recibo
 * no. Ver `apps/ai/parsing.py`.
 */
export interface ParseCandidate {
  type: TransactionType;
  amount: string | null;
  currency: string | null;
  date: ISODate;
  merchant: string;
  description: string;
  /** La cartera que nombró la frase; `null` = el cliente se queda con la suya. */
  wallet: string | null;
  wallet_source: 'text' | null;
  category: string | null;
  category_source: 'history' | 'ai' | null;
  confidence: Record<string, ConfidenceLevel>;
  possible_duplicates: PossibleDuplicate[];
}

/** `POST /ai/chat/` — respuesta a una pregunta sobre las finanzas del
 * workspace. `function_used` es informativo (qué función de reportes
 * contestó, o `null` si la pregunta no daba para ninguna); el cliente no
 * necesita hacer nada con él más que mostrarlo si quiere. */
export interface ChatAnswer {
  answer: string;
  function_used: string | null;
}

/** Resultado de `POST /push-devices/test/`: un renglón por dispositivo de la cuenta. */
export interface PushTestResponse {
  devices: number;
  results: { device: UUID; ok: boolean; status: number | null; detail: string }[];
}
