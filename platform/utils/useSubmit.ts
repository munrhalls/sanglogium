import { useRef, useState, type FormEvent } from "react";

const NOT_DONE = "This did not go through. Check your connection and that you are still signed in, then try again.";

// One form, one try at a time: <form {...formProps}>. What was typed stays when a try fails.
// work returns what to tell the person, or null when it is done. If it throws, the person reads NOT_DONE instead of losing the page.
export function useSubmit(work: (data: FormData) => Promise<string | null>, { clearWhenDone = false } = {}) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  async function submit(data: FormData, form?: HTMLFormElement) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    setDone(false);
    let problem: string | null;
    try {
      problem = await work(data);
    } catch {
      problem = NOT_DONE;
    }
    if (problem === null && clearWhenDone) form?.reset();
    setError(problem);
    setDone(problem === null);
    setPending(false);
    busy.current = false;
  }

  const formProps = {
    // For a press before this code has loaded: React keeps it and runs it then.
    // Without it the browser itself would send the form, with every typed field, a password too, in the web address.
    action: (data: FormData) => submit(data),
    // For every later press: React empties a form after its action, and what was typed must stay.
    onSubmit(event: FormEvent<HTMLFormElement>) {
      event.preventDefault();
      void submit(new FormData(event.currentTarget), event.currentTarget);
    },
  };

  return { error, done, pending, formProps };
}
