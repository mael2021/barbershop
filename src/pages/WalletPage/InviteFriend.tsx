import { useRef, useState } from "react";
import { Copy, UserRoundPlus } from "lucide-react";
import { invitationParam } from "@/lib/visitCard";

export const InviteFriend = ({ code }: { code: string }) => {
  const linkField = useRef<HTMLInputElement>(null);
  const [copyMessage, setCopyMessage] = useState("");
  const invitation = new URL("/", window.location.origin);
  invitation.searchParams.set(invitationParam, code);
  const link = invitation.href;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopyMessage("Enlace copiado.");
    } catch {
      linkField.current?.focus();
      linkField.current?.select();
      setCopyMessage("Copia el enlace seleccionado para compartirlo.");
    }
  };

  return (
    <section
      aria-labelledby="wallet-invite-title"
      className="flex flex-col rounded-3xl border border-white/10 bg-(--wallet-surface) p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-(--wallet-soft) text-(--wallet-accent)">
          <UserRoundPlus aria-hidden="true" className="size-5" />
        </span>
        <h2 id="wallet-invite-title" className="text-lg font-bold">
          Invita a un amigo
        </h2>
        <span className="ml-auto rounded-full border border-(--wallet-accent)/25 bg-(--wallet-accent)/10 px-2.5 py-1 text-xs font-bold whitespace-nowrap text-(--wallet-accent)">
          +2 sellos
        </span>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-(--wallet-muted)">
        Comparte tu enlace. Cuando tu amigo haga su primera visita, tú ganas dos sellos.
      </p>

      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <input
          ref={linkField}
          aria-label="Enlace de invitación"
          readOnly
          value={link}
          onFocus={event => event.currentTarget.select()}
          className="min-h-11 min-w-0 flex-[1_1_8rem] rounded-xl border border-white/15 bg-(--wallet-background) px-3 font-mono text-xs text-(--wallet-text)/85 focus-visible:outline-2 focus-visible:outline-(--wallet-accent)"
        />
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-(--wallet-soft) px-3 py-2 text-sm font-bold whitespace-nowrap text-(--wallet-accent) transition-colors hover:bg-[color-mix(in_srgb,var(--wallet-soft)_86%,var(--wallet-accent))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--wallet-accent) sm:flex-none"
        >
          <Copy aria-hidden="true" className="size-4" />
          Copiar enlace
        </button>
      </div>
      <p role="status" className="mt-2 text-xs text-(--wallet-muted) empty:hidden">
        {copyMessage}
      </p>
    </section>
  );
};
