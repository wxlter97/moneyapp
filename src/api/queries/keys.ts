import type { TransactionListParams, WalletListParams } from '@/api/resources';
import type { ISODate } from '@/api/types';

/**
 * Fábrica de query keys. Todo lo scoped por workspace lleva `ws` en la key para
 * que al cambiar de workspace React Query trate los datos como otra colección.
 */
export const qk = {
  me: () => ['me'] as const,
  workspaces: () => ['workspaces'] as const,
  notificationPreferences: () => ['notification-preferences'] as const,
  /** No van por workspace: es el historial del usuario, no de un presupuesto. */
  notifications: () => ['notifications'] as const,
  unreadNotificationCount: () => ['notifications', 'unread-count'] as const,
  plans: () => ['plans'] as const,
  myPlan: () => ['billing', 'me'] as const,
  /** No van por workspace: la invitación es a alguien que ni es miembro todavía. */
  myInvitations: () => ['invitations', 'mine'] as const,
  bankEmailSchemas: () => ['bank-email-schemas'] as const,
  loyaltyBanks: () => ['loyalty-banks'] as const,
  loyaltyCategoryTypes: () => ['loyalty-category-types'] as const,
  cardProducts: () => ['card-products'] as const,
  loyaltyMerchants: () => ['loyalty-merchants'] as const,
  /** No va por workspace: la cuota de IA es del usuario, no del presupuesto. */
  aiStatus: () => ['ai', 'status'] as const,
  /** No va por workspace: es un interruptor de la instalación entera. */
  moduleFlags: () => ['module-flags'] as const,

  ws: (ws: string | null) => ({
    all: ['ws', ws] as const,

    memberships: () => ['ws', ws, 'memberships'] as const,
    workspaceInvitations: () => ['ws', ws, 'workspace-invitations'] as const,
    personalTokens: () => ['ws', ws, 'personal-tokens'] as const,
    exchangeRates: () => ['ws', ws, 'exchange-rates'] as const,

    wallets: (params?: WalletListParams) =>
      ['ws', ws, 'wallets', params ?? {}] as const,
    wallet: (id: string) => ['ws', ws, 'wallet', id] as const,
    walletProjection: (id: string) => ['ws', ws, 'wallet', id, 'projection'] as const,
    walletInterestProjection: (id: string, year?: number, month?: number) =>
      ['ws', ws, 'wallet', id, 'interest-projection', year ?? null, month ?? null] as const,
    walletStatement: (id: string, asOf?: string) =>
      ['ws', ws, 'wallet', id, 'statement', asOf ?? 'today'] as const,
    walletStatements: () => ['ws', ws, 'wallets', 'statements'] as const,
    walletStatementCycles: (id: string, count: number) =>
      ['ws', ws, 'wallet', id, 'statement-cycles', count] as const,
    walletReconcile: (id: string, balance: string) =>
      ['ws', ws, 'wallet', id, 'reconcile', balance] as const,
    walletCardSpending: (id: string, from: string, to: string) =>
      ['ws', ws, 'wallet', id, 'card-spending', from, to] as const,
    walletPeriodSummary: (id: string, from: string, to: string) =>
      ['ws', ws, 'wallet', id, 'period-summary', from, to] as const,
    categories: () => ['ws', ws, 'categories'] as const,
    categoriesDeleted: () => ['ws', ws, 'categories', 'deleted'] as const,

    tags: () => ['ws', ws, 'tags'] as const,
    merchantRules: () => ['ws', ws, 'merchant-rules'] as const,
    tagSummary: () => ['ws', ws, 'tags', 'summary'] as const,

    transactions: (params?: TransactionListParams) =>
      ['ws', ws, 'transactions', params ?? {}] as const,
    transactionsPaged: (params?: TransactionListParams) =>
      ['ws', ws, 'transactions', 'paged', params ?? {}] as const,
    transactionTotals: (params?: TransactionListParams) =>
      ['ws', ws, 'transactions', 'totals', params ?? {}] as const,
    transactionBreakdown: (params?: TransactionListParams) =>
      ['ws', ws, 'transactions', 'breakdown', params ?? {}] as const,
    transaction: (id: string) => ['ws', ws, 'transaction', id] as const,
    receiptImage: (id: string) => ['ws', ws, 'transaction', id, 'receipt'] as const,

    people: () => ['ws', ws, 'people'] as const,
    personBalances: () => ['ws', ws, 'person-balances'] as const,

    categoryBudgets: (periodStart?: ISODate) =>
      ['ws', ws, 'category-budgets', periodStart ?? null] as const,

    recurringExpenses: () => ['ws', ws, 'recurring-expenses'] as const,
    recurringExpense: (id: string) => ['ws', ws, 'recurring-expense', id] as const,
    recurringSuggestions: () => ['ws', ws, 'recurring-suggestions'] as const,

    installments: () => ['ws', ws, 'installments'] as const,
    installment: (id: string) => ['ws', ws, 'installment', id] as const,

    monthlySnapshots: () => ['ws', ws, 'monthly-snapshots'] as const,

    emailImportLogs: (status?: string) =>
      ['ws', ws, 'email-import-logs', status ?? 'all'] as const,
    emailImportLog: (id: string) => ['ws', ws, 'email-import-log', id] as const,

    reportNetWorth: () => ['ws', ws, 'reports', 'net-worth'] as const,
    reportSummary: () => ['ws', ws, 'reports', 'summary'] as const,
    reportBudget: (periodStart?: ISODate) =>
      ['ws', ws, 'reports', 'budget', periodStart ?? null] as const,
    reportCashflow: (months: number) => ['ws', ws, 'reports', 'cashflow', months] as const,
    reportCategoryTrends: (months: number) =>
      ['ws', ws, 'reports', 'category-trends', months] as const,
    reportScheduled: (range?: { since?: string; until?: string }) =>
      ['ws', ws, 'reports', 'scheduled', range ?? {}] as const,
    reportMembers: (year: number, month: number) =>
      ['ws', ws, 'reports', 'members', year, month] as const,
    reportCanAfford: (amount: string, category?: string) =>
      ['ws', ws, 'reports', 'can-afford', amount, category ?? null] as const,
    reportPeriodReview: (start?: string) => ['ws', ws, 'reports', 'period-review', start ?? null] as const,
    reportEmergencyFund: () => ['ws', ws, 'reports', 'emergency-fund'] as const,
    reportYearReview: (year: number) => ['ws', ws, 'reports', 'year-review', year] as const,
    reportFixedCosts: () => ['ws', ws, 'reports', 'fixed-costs'] as const,
    reportDebtPlan: (extra: string) => ['ws', ws, 'reports', 'debt-plan', extra] as const,
    reportActiveDebtPlan: () => ['ws', ws, 'reports', 'debt-plan-active'] as const,
    reportDailyBalance: () => ['ws', ws, 'reports', 'daily-balance'] as const,
    reportSplitIncome: (amount: string) => ['ws', ws, 'reports', 'split-income', amount] as const,
    reportForecast: () => ['ws', ws, 'reports', 'forecast'] as const,
    reportSavingsPlan: () => ['ws', ws, 'reports', 'savings-plan'] as const,
    walletContributions: (id: string) => ['ws', ws, 'wallet', id, 'contributions'] as const,

    loyaltyMovements: (wallet?: string) => ['ws', ws, 'loyalty-movements', wallet ?? 'all'] as const,
    loyaltyEarnings: (wallet?: string) => ['ws', ws, 'loyalty-earnings', wallet ?? 'all'] as const,
    loyaltySummary: (range?: { date_after?: string; date_before?: string }) =>
      ['ws', ws, 'loyalty-summary', range ?? {}] as const,

    supportTickets: (params?: { status?: string; type?: string }) =>
      ['ws', ws, 'support-tickets', params ?? {}] as const,
    supportTicket: (id: string) => ['ws', ws, 'support-ticket', id] as const,

    gamificationSummary: () => ['ws', ws, 'gamification-summary'] as const,
  }),
};
