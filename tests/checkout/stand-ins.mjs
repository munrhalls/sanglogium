// Stand-ins for the outside systems the checkout proofs use: the clock, the bot check (Turnstile),
// the catalog (Sanity prices) and the bank (Stripe). They replace only those outside systems and
// keep their rules: proof 0 checks the bank. Every port method records { method, args } in `calls`,
// including calls that then throw. This file imports nothing; errors carry `kind`.

const copy = (value) => structuredClone(value)

// Bank errors: kind is "unavailable" (no answer) or "refused" (Stripe said no).
function bankError(kind, message) {
  return Object.assign(new Error(message), { kind })
}

export function clock(start) {
  const calls = []
  let current = start
  return {
    calls,
    now() {
      calls.push({ method: 'now', args: [] })
      return current
    },
    advance(delta) {
      current += delta
    },
  }
}

export function botCheck() {
  const calls = []
  return {
    calls,
    async verify(token) {
      calls.push({ method: 'verify', args: [token] })
      return token === 'pass'
    },
  }
}

export function catalog(table) {
  const calls = []
  return {
    calls,
    async prices(ids) {
      calls.push({ method: 'prices', args: [ids] })
      return ids
        .filter((id) => Object.hasOwn(table, id))
        .map((id) => ({ id, title: table[id].title, unitGrosz: table[id].unitGrosz }))
    },
  }
}

const CANCELABLE = ['requires_payment_method', 'requires_confirmation', 'requires_action', 'requires_capture']

export function bank(clock) {
  const calls = []
  const payments = new Map() // id -> Payment, in creation order
  const moves = [] // MoneyMove, in the order added
  const createKeys = new Map() // createPayment idempotency key -> { amount, response }
  const cancelKeys = new Map() // cancelPayment idempotency key -> response
  let n = 0
  let isDark = false

  const find = (id) => {
    const payment = payments.get(id)
    if (!payment) throw bankError('refused', `no payment ${id}`)
    return payment
  }
  // Records the call, then answers "unavailable" while dark.
  const guarded = (method, args) => {
    calls.push({ method, args })
    if (isDark) throw bankError('unavailable', 'bank dark')
  }

  const b = {
    calls,
    onCreate: undefined,

    async createPayment(p) {
      guarded('createPayment', [p])
      const seen = createKeys.get(p.idempotencyKey)
      if (seen) {
        if (p.amount !== seen.amount) throw bankError('refused', 'idempotency key reused with other parameters')
        return copy(seen.response)
      }
      await b.onCreate?.(p)
      n += 1
      const id = 'pi_' + n
      payments.set(id, {
        id,
        status: 'requires_payment_method',
        amount: p.amount,
        currency: 'pln',
        clientSecret: id + '_secret',
        metadata: { ...p.metadata },
        shipping: { name: p.shipping.name, phone: p.shipping.phone },
        receiptEmail: p.receiptEmail,
        charge: null,
        failedCharges: 0,
        created: Math.floor(clock.now() / 1000),
      })
      const response = copy(payments.get(id))
      createKeys.set(p.idempotencyKey, { amount: p.amount, response })
      return copy(response)
    },

    async readPayment(id) {
      guarded('readPayment', [id])
      return copy(find(id))
    },

    async cancelPayment(id, idempotencyKey) {
      guarded('cancelPayment', [id, idempotencyKey])
      if (cancelKeys.has(idempotencyKey)) return copy(cancelKeys.get(idempotencyKey))
      const payment = find(id)
      if (!CANCELABLE.includes(payment.status)) throw bankError('refused', `cannot cancel ${payment.status}`)
      payment.status = 'canceled'
      const response = copy(payment)
      cancelKeys.set(idempotencyKey, response)
      return copy(response)
    },

    async moneyMoves(paymentId) {
      guarded('moneyMoves', [paymentId])
      return moves.filter((m) => m.paymentId === paymentId).map((m) => copy(m))
    },

    async succeededSince(epochSeconds) {
      guarded('succeededSince', [epochSeconds])
      return [...payments.values()]
        .filter((p) => p.status === 'succeeded' && p.created >= epochSeconds)
        .map((p) => copy(p))
    },

    async moneyMovesSince(epochSeconds) {
      guarded('moneyMovesSince', [epochSeconds])
      return moves.filter((m) => m.at >= epochSeconds).map((m) => copy(m))
    },

    // Not async; works while dark, since it checks the signature locally.
    readEvent(rawBody, signature) {
      calls.push({ method: 'readEvent', args: [rawBody, signature] })
      if (signature !== 'proof-signed') throw bankError('refused', 'bad signature')
      const { type, paymentId } = JSON.parse(rawBody)
      return { type, paymentId }
    },

    // Stripe's side: not recorded in calls, works while dark.
    succeed(id) {
      const payment = find(id)
      if (payment.status === 'canceled' || payment.status === 'succeeded') {
        throw bankError('refused', `cannot succeed ${payment.status}`)
      }
      payment.status = 'succeeded'
      payment.charge = { id: 'ch_' + id.replace(/^pi_/, ''), amount: payment.amount }
    },

    fail(id) {
      const payment = find(id)
      payment.failedCharges += 1
      payment.status = 'requires_payment_method'
    },

    process(id) {
      find(id).status = 'processing'
    },

    dark() {
      isDark = true
    },

    light() {
      isDark = false
    },

    addMove(move) {
      moves.push({
        paymentId: move.paymentId,
        kind: move.kind,
        amount: move.amount,
        stripeId: move.stripeId,
        at: move.at,
      })
    },

    seed(payment) {
      payments.set(payment.id, copy(payment))
    },

    event(type, paymentId) {
      return JSON.stringify({ type, paymentId })
    },

    peek(id) {
      const payment = payments.get(id)
      return payment ? copy(payment) : undefined
    },
  }
  return b
}
