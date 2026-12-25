"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { PaidOrder } from "@/features/checkout";
import { findOrdersAction } from "@/features/admin/actions/findOrdersAction";
import { groupOrders } from "@/features/admin/core/rules/groupOrders";
import type { Answer } from "@/features/admin/core/types/adminTypes";
import { ask, NO_ANSWER } from "@/features/admin/state/ask";
import { AnswerBar } from "./AnswerBar";
import { OrderList } from "./OrderList";

export function OrdersBoard({ orders }: { orders: PaidOrder[] }) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; orders: PaidOrder[] } | null>(null);
  const [finding, startFinding] = useTransition();
  const bar = useRef<HTMLDivElement>(null);
  const { toSend, returned, sent } = groupOrders(orders);

  // A card that leaves its list takes the keyboard's place with it; the next Tab then goes on from the answer, above the lists.
  useEffect(() => {
    if (answer && document.activeElement === document.body) bar.current?.focus();
  }, [answer, orders]);

  function find(text: string) {
    if (!text.trim()) return setFound(null);
    startFinding(async () => {
      const matches = await ask(() => findOrdersAction(text));
      if (matches) setFound({ query: text, orders: matches });
      else setAnswer(NO_ANSWER);
    });
  }

  // The lists come back changed with the answer; found orders are looked up again.
  function answered(next: Answer) {
    setAnswer(next);
    if (found) find(found.query);
  }

  return (
    <>
      <form role="search" action={() => find(query)} className="mt-6 flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 grow basis-64 flex-col gap-1 text-sm text-text-secondary">
          Find any paid order by its number, or the buyer&apos;s name or email
          <input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={100} autoComplete="off" spellCheck={false} className="input-field" />
        </label>
        <button type="submit" disabled={finding} className="btn-secondary px-6 py-3 disabled:opacity-40">
          {finding ? "Looking…" : "Find"}
        </button>
        {found && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setFound(null);
            }}
            className="px-2 py-3 text-sm text-text-body underline"
          >
            Back to all orders
          </button>
        )}
      </form>
      <AnswerBar ref={bar} answer={answer} onClose={() => setAnswer(null)} />

      {found ? (
        <OrderList
          title={`Found for “${found.query}”`}
          note={found.orders.length === 20 ? "Only the newest 20 are shown. Add a word to narrow them down." : null}
          empty="No paid order matches."
          orders={found.orders}
          onAnswer={answered}
        />
      ) : (
        <>
          <OrderList
            title="To send"
            note="The longest waiting first. To cancel an order, refund it in Stripe; it then leaves this list."
            empty="Nothing to send."
            orders={toSend}
            onAnswer={answered}
          />
          {returned.length > 0 && (
            <OrderList
              title="Do not send: the money went back"
              note="Their units are not for sale again by themselves. If they are still on the shelf, count them on the Stock page."
              orders={returned}
              onAnswer={answered}
            />
          )}
          <OrderList title="Sent in the last 30 days" empty="Nothing sent yet." orders={sent} onAnswer={answered} />
        </>
      )}
    </>
  );
}
