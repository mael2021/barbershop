import { useState } from "react";
import { Check, Copy, Share2, UserRoundPlus } from "lucide-react";
import { publicSiteUrl } from "@/consts/features";
import { invitationParam } from "@/lib/visitCard";

export const InviteFriend = ({ code }: { code: string }) => {
  const [copied, setCopied] = useState(false);
  const [copyMessage, setCopyMessage] = useState("");
  const invitation = new URL("/", publicSiteUrl);
  invitation.searchParams.set(invitationParam, code);
  const link = invitation.href;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setCopyMessage("Enlace copiado.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyMessage("Selecciona y copia el enlace para compartirlo.");
    }
  };

  const shareLink = async () => {
    if (!canShare) return;
    try {
      await navigator.share({
        title: "Master Cuts Barbería",
        text: "Agenda tu corte en Master Cuts con mi enlace de invitación:",
        url: link,
      });
    } catch {
      // Cancelado por el usuario.
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--wallet-soft) text-(--wallet-accent)">
          <UserRoundPlus aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="wallet-invite-title" className="text-base font-bold text-(--wallet-text)">
            Invita a un amigo
          </h2>
          <p className="text-xs text-(--wallet-muted)">Ganas 2 sellos cuando complete su primera visita.</p>
        </div>
        <span className="rounded-full border border-(--wallet-accent)/30 bg-(--wallet-accent)/12 px-2.5 py-1 text-xs font-bold whitespace-nowrap text-(--wallet-accent)">
          +2 sellos
        </span>
      </div>

      <div className="rounded-xl border border-white/12 bg-black/25 px-3.5 py-3 font-mono text-xs leading-relaxed break-all text-(--wallet-text)/90 select-all">
        {link}
      </div>

      <div className={`grid gap-2.5 ${canShare ? "grid-cols-2" : "grid-cols-1"}`}>
        <button
          type="button"
          onClick={() => void copyLink()}
          className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-(--wallet-accent)/35 bg-(--wallet-soft) px-4 py-2 text-sm font-bold text-(--wallet-accent) transition-colors hover:bg-(--wallet-accent) hover:text-(--wallet-on-accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--wallet-accent)"
        >
          {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
          {copied ? "Copiado" : "Copiar enlace"}
        </button>

        {canShare && (
          <button
            type="button"
            onClick={() => void shareLink()}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-bold text-(--wallet-text) transition-colors hover:border-white/30 hover:bg-white/10"
          >
            <Share2 aria-hidden="true" className="size-4" />
            Compartir
          </button>
        )}
      </div>

      <p role="status" className="text-xs text-(--wallet-muted) empty:hidden">
        {copyMessage}
      </p>
    </div>
  );
};
