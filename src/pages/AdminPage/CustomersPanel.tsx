import { useMemo, useState } from "react";
import {
  Gift,
  Mail,
  Minus,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Stamp,
  Trash2,
  UserRoundPlus,
  Users,
} from "lucide-react";
import { toast } from "@pheralb/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { stampGoal, surpriseRewards } from "@/lib/visitCard";
import { supabase } from "@/supabase/client";
import { adminResponseStatus, formatShortDateTime, type CustomerRecord } from "./types";

type CustomerFilter = "all" | "ready" | "redeemed";
type CustomerSort = "last_sign_in" | "balance" | "visits" | "redemptions" | "name";

interface CustomersPanelProps {
  adminSession: string;
  customers: CustomerRecord[];
  isLoading: boolean;
  loadError: string;
  onRefresh: () => Promise<void>;
  onCustomersChange: (updater: (previous: CustomerRecord[]) => CustomerRecord[]) => void;
  onSessionExpired: () => void;
}

const getInitials = (customer: CustomerRecord) => {
  const source = customer.full_name.trim() || customer.email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return parts.slice(0, 2).map(part => part[0]?.toUpperCase() ?? "").join("") || "MC";
};

const summarizeRewards = (customer: CustomerRecord) => {
  if (customer.rewards_history.length === 0) return "";
  const counts = new Map<string, number>();
  for (const item of customer.rewards_history) {
    counts.set(item.reward, (counts.get(item.reward) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([reward, count]) => `${count} ${reward}`)
    .join(" · ");
};

export const CustomersPanel = ({
  adminSession,
  customers,
  isLoading,
  loadError,
  onRefresh,
  onCustomersChange,
  onSessionExpired,
}: CustomersPanelProps) => {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CustomerFilter>("all");
  const [sortBy, setSortBy] = useState<CustomerSort>("last_sign_in");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [referralTargetId, setReferralTargetId] = useState<string | null>(null);
  const [selectedInviterId, setSelectedInviterId] = useState("");
  const [inviterSearch, setInviterSearch] = useState("");
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers
      .filter(customer => {
        if (filter === "ready" && customer.balance < stampGoal) return false;
        if (filter === "redeemed" && customer.redemptions_count === 0) return false;
        if (!q) return true;
        return (
          customer.full_name.toLowerCase().includes(q) ||
          customer.email.toLowerCase().includes(q) ||
          (customer.phone ?? "").includes(q) ||
          customer.card_code.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        switch (sortBy) {
          case "balance":
            return b.balance - a.balance || b.visits_count - a.visits_count;
          case "visits":
            return b.visits_count - a.visits_count || b.balance - a.balance;
          case "redemptions":
            return b.redemptions_count - a.redemptions_count || b.balance - a.balance;
          case "name":
            return (a.full_name || a.email).localeCompare(b.full_name || b.email, "es");
          case "last_sign_in":
          default:
            return (b.last_sign_in_at ?? b.created_at).localeCompare(a.last_sign_in_at ?? a.created_at);
        }
      });
  }, [customers, filter, query, sortBy]);

  const mutateStamp = async (customer: CustomerRecord, direction: "add" | "remove") => {
    if (busyUserId !== null) return;
    if (direction === "remove" && customer.balance <= 0) return;

    setBusyUserId(customer.id);
    try {
      const action = direction === "add" ? "add_stamp" : "remove_stamp";
      const { data, error } = await supabase.functions.invoke<{
        ok: boolean;
        balance?: number;
        visits_count?: number;
        reason?: string;
      }>("admin-reservations", {
        body: { action, token: adminSession, userId: customer.id },
      });

      if (adminResponseStatus(error) === 401) {
        onSessionExpired();
        return;
      }
      if (error || !data) throw error ?? new Error("Respuesta vacía");
      if (!data.ok) {
        toast.warning({
          text: direction === "remove" ? "Sin sellos por quitar" : "No se pudo sumar el sello",
          description: data.reason === "no_stamps" ? "Este cliente ya tiene 0 sellos." : "Cliente no encontrado.",
        });
        return;
      }

      const nextBalance = data.balance ?? (direction === "add" ? customer.balance + 1 : Math.max(customer.balance - 1, 0));
      const nextVisits = data.visits_count ?? customer.visits_count;
      onCustomersChange(previous =>
        previous.map(item =>
          item.id === customer.id
            ? {
                ...item,
                balance: nextBalance,
                visits_count: nextVisits,
                last_visit_at: direction === "add" ? new Date().toISOString() : item.last_visit_at,
              }
            : item,
        ),
      );

      toast.success({
        text: direction === "add" ? "+1 sello agregado" : "−1 sello eliminado",
        description: `${customer.full_name || customer.email}: ${nextBalance} / ${stampGoal} sellos (${nextVisits} visitas).`,
      });
    } catch (error) {
      console.error("Error ajustando sellos:", error);
      toast.error({
        text: "Error al actualizar sellos",
        description: "Verifica que la migración de clientes y la función admin-reservations estén aplicadas.",
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const redeemReward = async (customer: CustomerRecord, reward: (typeof surpriseRewards)[number]) => {
    if (busyUserId !== null || customer.balance < stampGoal) return;

    setBusyUserId(customer.id);
    try {
      const { data, error } = await supabase.functions.invoke<{
        ok: boolean;
        balance?: number;
        reason?: string;
      }>("admin-reservations", {
        body: { action: "redeem", token: adminSession, cardCode: customer.card_code, reward },
      });

      if (adminResponseStatus(error) === 401) {
        onSessionExpired();
        return;
      }
      if (error || !data) throw error ?? new Error("Respuesta vacía");
      if (!data.ok) {
        toast.warning({
          text: "No se pudo canjear",
          description: data.reason === "insufficient_stamps" ? "El cliente no tiene sellos suficientes." : "Tarjeta no encontrada.",
        });
        return;
      }

      const nextBalance = data.balance ?? 0;
      const newReward = {
        id: Date.now(),
        reward,
        stamps_used: customer.balance,
        created_at: new Date().toISOString(),
      };
      onCustomersChange(previous =>
        previous.map(item =>
          item.id === customer.id
            ? {
                ...item,
                balance: nextBalance,
                redemptions_count: item.redemptions_count + 1,
                rewards_history: [newReward, ...item.rewards_history],
              }
            : item,
        ),
      );
      toast.success({
        text: `Premio entregado: ${reward}`,
        description: `La tarjeta de ${customer.full_name || customer.email} se reinició a ${nextBalance} / ${stampGoal} sellos.`,
      });
    } catch (error) {
      console.error("Error canjeando regalo:", error);
      toast.error({ text: "Error al canjear", description: "No se pudo registrar el regalo. Inténtalo de nuevo." });
    } finally {
      setBusyUserId(null);
    }
  };

  const openReferralPicker = (customer: CustomerRecord) => {
    if (referralTargetId === customer.id) {
      setReferralTargetId(null);
      setSelectedInviterId("");
      setInviterSearch("");
      return;
    }
    const defaultInviter =
      customer.referred_by && customers.some(c => c.id === customer.referred_by && c.id !== customer.id)
        ? customer.referred_by
        : "";
    setReferralTargetId(customer.id);
    setSelectedInviterId(defaultInviter);
    setInviterSearch("");
  };

  const awardReferralBoth = async (invited: CustomerRecord) => {
    if (busyUserId !== null || !selectedInviterId || selectedInviterId === invited.id) return;
    const inviter = customers.find(c => c.id === selectedInviterId);
    if (!inviter) return;

    setBusyUserId(invited.id);
    try {
      const { data, error } = await supabase.functions.invoke<{
        ok: boolean;
        invited_balance?: number;
        inviter_balance?: number;
        reason?: string;
      }>("admin-reservations", {
        body: {
          action: "referral_bonus",
          token: adminSession,
          invitedUserId: invited.id,
          inviterUserId: inviter.id,
        },
      });

      if (adminResponseStatus(error) === 401) {
        onSessionExpired();
        return;
      }
      if (error || !data) throw error ?? new Error("Respuesta vacía");
      if (!data.ok) {
        toast.warning({
          text: "No se pudo aplicar el bono",
          description:
            data.reason === "already_awarded"
              ? "Este usuario ya recibió su bono por invitación anteriormente."
              : "Verifica los usuarios seleccionados.",
        });
        if (data.reason === "already_awarded") {
          onCustomersChange(prev => prev.map(c => (c.id === invited.id ? { ...c, referral_awarded: true } : c)));
          setReferralTargetId(null);
        }
        return;
      }

      onCustomersChange(previous =>
        previous.map(item => {
          if (item.id === invited.id) {
            return {
              ...item,
              balance: data.invited_balance ?? item.balance + 2,
              referral_stamps: item.referral_stamps + 2,
              referred_by: item.referred_by ?? inviter.id,
              referral_awarded: true,
            };
          }
          if (item.id === inviter.id) {
            return {
              ...item,
              balance: data.inviter_balance ?? item.balance + 2,
              referral_stamps: item.referral_stamps + 2,
            };
          }
          return item;
        }),
      );

      setReferralTargetId(null);
      setSelectedInviterId("");
      setInviterSearch("");
      toast.success({
        text: "+2 sellos a ambos usuarios 🎉",
        description: `${invited.full_name || invited.email} y ${inviter.full_name || inviter.email} recibieron +2 sellos cada uno.`,
      });
    } catch (error) {
      console.error("Error aplicando bono de referido:", error);
      toast.error({
        text: "Error al aplicar bono",
        description: "Verifica que la migración más reciente esté aplicada en Supabase.",
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const deleteCustomer = async (customer: CustomerRecord) => {
    if (busyUserId !== null) return;
    setBusyUserId(customer.id);
    try {
      const { data, error } = await supabase.functions.invoke<{ deleted?: boolean; error?: string }>(
        "admin-reservations",
        { body: { action: "delete_user", token: adminSession, userId: customer.id } },
      );

      const status = adminResponseStatus(error);
      if (status === 401) {
        onSessionExpired();
        return;
      }
      if (status === 403) {
        toast.warning({
          text: "Cuenta protegida",
          description: "No se puede eliminar una cuenta de administrador.",
        });
        return;
      }
      if (error || !data?.deleted) throw error ?? new Error("No se pudo eliminar el usuario");

      onCustomersChange(previous => previous.filter(item => item.id !== customer.id));
      if (referralTargetId === customer.id) setReferralTargetId(null);
      setConfirmDeleteUserId(null);
      toast.success({
        text: "Usuario eliminado",
        description: `Se eliminó la cuenta y tarjeta de ${customer.full_name || customer.email}.`,
      });
    } catch (error) {
      console.error("Error eliminando usuario:", error);
      toast.error({
        text: "Error al eliminar usuario",
        description: "No se pudo eliminar la cuenta. Inténtalo de nuevo.",
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const readyCount = customers.filter(c => c.balance >= stampGoal).length;
  const redeemedUsersCount = customers.filter(c => c.redemptions_count > 0).length;

  return (
    <div className="space-y-4">
      {/* Barra de búsqueda, filtros y orden */}
      <div className="rounded-2xl border border-white/10 bg-[#1c1c22] p-3.5 sm:p-4">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-3">
          <div className="relative flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" />
            <Input
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Buscar por nombre, correo, teléfono o código MC-..."
              aria-label="Buscar clientes"
              className="h-11 border-white/10 bg-[#121216] pl-9 text-base text-white placeholder-gray-500 focus-visible:border-spray-orange sm:h-10 sm:text-sm"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="customers-sort">Ordenar clientes</label>
            <select
              id="customers-sort"
              value={sortBy}
              onChange={event => setSortBy(event.target.value as CustomerSort)}
              className="h-11 min-w-0 flex-1 cursor-pointer rounded-md border border-white/10 bg-[#121216] px-3 text-base text-gray-200 focus:border-spray-orange focus:outline-none sm:h-10 sm:flex-none sm:text-sm"
            >
              <option value="last_sign_in">Orden: Último acceso</option>
              <option value="balance">Orden: Más sellos</option>
              <option value="visits">Orden: Más visitas</option>
              <option value="redemptions">Orden: Más regalos</option>
              <option value="name">Orden: Nombre A–Z</option>
            </select>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void onRefresh()}
              disabled={isLoading}
              aria-label="Actualizar clientes"
              className="h-11 shrink-0 cursor-pointer border-white/10 bg-[#121216] px-3 text-gray-200 hover:border-spray-orange hover:bg-[#19191f] hover:text-spray-orange sm:h-10"
            >
              <RefreshCw className={`size-4 ${isLoading ? "animate-spin" : ""}`} />
              <span className="ml-1.5 hidden sm:inline">Actualizar</span>
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              ["all", `Todos (${customers.length})`],
              ["ready", `Listos para regalo (${readyCount})`],
              ["redeemed", `Con regalos (${redeemedUsersCount})`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                filter === value
                  ? "border-spray-orange/60 bg-spray-orange/15 text-spray-orange"
                  : "border-white/10 bg-[#121216] text-gray-300 hover:border-white/25 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loadError && (
        <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          {loadError}
        </div>
      )}

      {isLoading && customers.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#1c1c22] py-12 text-center text-sm text-gray-400">
          Cargando clientes registrados…
        </div>
      ) : filteredCustomers.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#1c1c22] py-12 text-center text-gray-400">
          <Users className="mx-auto mb-3 size-10 opacity-40" />
          <p className="text-sm font-medium text-gray-300">
            {customers.length === 0 ? "Aún no hay usuarios registrados" : "Ningún cliente coincide con el filtro"}
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {filteredCustomers.map(customer => {
            const isBusy = busyUserId === customer.id;
            const progress = Math.min((customer.balance / stampGoal) * 100, 100);
            const readyForReward = customer.balance >= stampGoal;
            const isProtected =
              Boolean(customer.is_protected) || customer.email.trim().toLowerCase() === "christian.24padillajime11@gmail.com";
            const rewardsSummary = summarizeRewards(customer);
            const isReferralOpen = referralTargetId === customer.id;
            const inviterRecord = customer.referred_by ? customers.find(c => c.id === customer.referred_by) : undefined;
            const inviterOptions = isReferralOpen
              ? customers.filter(candidate => {
                  if (candidate.id === customer.id) return false;
                  const term = inviterSearch.trim().toLowerCase();
                  if (!term) return true;
                  return (
                    candidate.full_name.toLowerCase().includes(term) ||
                    candidate.email.toLowerCase().includes(term) ||
                    (candidate.phone ?? "").includes(term) ||
                    candidate.card_code.toLowerCase().includes(term)
                  );
                })
              : [];

            return (
              <article
                key={customer.id}
                className={`rounded-2xl border p-4 transition-colors sm:p-5 ${
                  readyForReward
                    ? "border-neon-green/35 bg-[#1b221c]"
                    : "border-white/10 bg-[#1c1c22] hover:border-white/20"
                }`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  {/* Info principal del usuario */}
                  <div className="flex min-w-0 items-start gap-3.5">
                    <div
                      aria-hidden="true"
                      className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-spray-orange/25 to-urban-purple/30 text-sm font-bold text-white ring-1 ring-white/10"
                    >
                      {getInitials(customer)}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-bold text-white">
                          {customer.full_name || "Sin nombre"}
                        </h3>
                        <span className="rounded-md border border-white/10 bg-black/30 px-2 py-0.5 font-mono text-[11px] text-gray-300">
                          {customer.card_code}
                        </span>
                        {isProtected && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-spray-orange/35 bg-spray-orange/15 px-2 py-0.5 text-[11px] font-bold text-spray-orange">
                            <Shield aria-hidden="true" className="size-3" />
                            Admin · Protegida
                          </span>
                        )}
                        {readyForReward && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-neon-green/15 px-2.5 py-0.5 text-[11px] font-bold text-neon-green">
                            <Sparkles aria-hidden="true" className="size-3" />
                            Regalo listo
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-300">
                        {customer.email && (
                          <span className="inline-flex max-w-full items-center gap-1.5">
                            <Mail aria-hidden="true" className="size-3.5 shrink-0 text-gray-400" />
                            <span className="truncate">{customer.email}</span>
                          </span>
                        )}
                        {customer.phone && (
                          <a
                            href={`tel:+52${customer.phone}`}
                            className="inline-flex items-center gap-1.5 text-electric-blue hover:underline"
                          >
                            <Phone aria-hidden="true" className="size-3.5 shrink-0" />
                            {customer.phone}
                          </a>
                        )}
                      </div>

                      <p className="text-[11px] text-gray-400">
                        Último acceso: <span className="text-gray-300">{formatShortDateTime(customer.last_sign_in_at)}</span>
                        {" · "}
                        Registro: <span className="text-gray-300">{formatShortDateTime(customer.created_at)}</span>
                      </p>
                    </div>
                  </div>

                  {/* Métricas + Controles de sellos */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:shrink-0">
                    <div className="grid grid-cols-3 gap-2 text-center sm:flex sm:items-center sm:gap-3">
                      <div className="min-w-0 rounded-xl border border-white/10 bg-[#121216] px-2 py-2 sm:px-3">
                        <p className="text-[11px] font-medium text-gray-400">Visitas</p>
                        <p className="text-base font-bold text-white tabular-nums sm:text-lg">{customer.visits_count}</p>
                      </div>

                      <div className="min-w-0 rounded-xl border border-white/10 bg-[#121216] px-2 py-2 sm:px-3">
                        <p className="text-[11px] font-medium text-gray-400">Regalos</p>
                        <p className="flex items-center justify-center gap-1 text-base font-bold text-spray-orange tabular-nums sm:text-lg">
                          <Gift aria-hidden="true" className="size-3.5 sm:size-4" />
                          {customer.redemptions_count}
                        </p>
                      </div>

                      <div className="min-w-0 rounded-xl border border-white/10 bg-[#121216] px-2 py-2 sm:min-w-[6.5rem] sm:px-3">
                        <p className="text-[11px] font-medium text-gray-400">Sellos</p>
                        <p className="text-base font-bold text-white tabular-nums sm:text-lg">
                          <span className={readyForReward ? "text-neon-green" : "text-electric-blue"}>
                            {customer.balance}
                          </span>
                          <span className="text-xs text-gray-400"> / {stampGoal}</span>
                        </p>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              readyForReward
                                ? "bg-neon-green"
                                : "bg-gradient-to-r from-spray-orange to-electric-blue"
                            }`}
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Botones +1 / -1 sello */}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy || customer.balance <= 0}
                        onClick={() => void mutateStamp(customer, "remove")}
                        aria-label={`Quitar 1 sello a ${customer.full_name || customer.email}`}
                        title="Quitar 1 sello"
                        className="h-11 flex-1 cursor-pointer border-red-500/30 bg-red-500/10 px-3 text-red-300 hover:border-red-400 hover:bg-red-500/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:flex-none"
                      >
                        <Minus className="mr-1 size-4" />1
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy || readyForReward}
                        onClick={() => void mutateStamp(customer, "add")}
                        aria-label={`Sumar 1 sello a ${customer.full_name || customer.email}`}
                        title={readyForReward ? "Canjea primero el premio para reiniciar a 0" : "Agregar 1 sello"}
                        className="h-11 flex-1 cursor-pointer bg-gradient-to-r from-spray-orange to-electric-blue px-3 font-bold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 sm:h-10 sm:flex-none"
                      >
                        {isBusy ? (
                          <RefreshCw className="mr-1 size-4 animate-spin" />
                        ) : (
                          <Plus className="mr-1 size-4" />
                        )}
                        1 sello
                      </Button>

                      {!customer.referral_awarded && customers.length > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => openReferralPicker(customer)}
                          aria-expanded={isReferralOpen}
                          className={`h-11 flex-1 cursor-pointer px-3 text-xs font-bold transition-colors sm:h-10 sm:flex-none ${
                            isReferralOpen
                              ? "border-urban-purple bg-urban-purple/25 text-white"
                              : "border-urban-purple/40 bg-urban-purple/10 text-purple-200 hover:border-urban-purple hover:bg-urban-purple/20 hover:text-white"
                          }`}
                        >
                          <UserRoundPlus className="mr-1.5 size-4" />
                          Invitado (+2 a ambos)
                        </Button>
                      )}

                      {!isProtected &&
                        (confirmDeleteUserId === customer.id ? (
                          <div className="flex w-full items-center gap-1.5 sm:w-auto">
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              disabled={isBusy}
                              onClick={() => void deleteCustomer(customer)}
                              className="h-11 flex-1 cursor-pointer bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-500 sm:h-10 sm:flex-none"
                            >
                              {isBusy ? <RefreshCw className="mr-1 size-3.5 animate-spin" /> : null}
                              Confirmar baja
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setConfirmDeleteUserId(null)}
                              className="h-11 flex-1 cursor-pointer border-white/15 bg-transparent px-2.5 text-xs text-gray-300 hover:bg-white/10 hover:text-white sm:h-10 sm:flex-none"
                            >
                              Cancelar
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteUserId(customer.id)}
                            aria-label={`Eliminar cuenta de ${customer.full_name || customer.email}`}
                            title="Eliminar usuario"
                            className="h-11 w-11 shrink-0 cursor-pointer border-red-500/30 bg-red-500/10 text-red-300 hover:border-red-400 hover:bg-red-500/20 hover:text-white sm:h-10 sm:w-auto sm:px-3"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        ))}
                    </div>
                  </div>
                </div>

                {/* Panel desplegable para elegir qué amigo lo invitó (+2 a ambos) */}
                {isReferralOpen && (
                  <div className="mt-3 space-y-3 rounded-xl border border-urban-purple/40 bg-[#14121d] p-3.5 sm:p-4">
                    <div className="space-y-0.5">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-purple-200 sm:text-sm">
                        <UserRoundPlus aria-hidden="true" className="size-4 shrink-0 text-urban-purple" />
                        ¿Qué amigo invitó a {customer.full_name || customer.email}?
                      </p>
                      <p className="text-xs text-gray-400">
                        Al confirmar se sumarán <strong className="text-white">+2 sellos</strong> a este cliente y{" "}
                        <strong className="text-white">+2 sellos</strong> al amigo que lo invitó.
                      </p>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <Input
                        type="search"
                        value={inviterSearch}
                        onChange={event => setInviterSearch(event.target.value)}
                        placeholder="Filtrar amigo por nombre o correo…"
                        aria-label="Filtrar amigo que invitó"
                        className="h-11 border-white/10 bg-[#1c1c22] text-base text-white placeholder-gray-500 focus-visible:border-urban-purple sm:h-10 sm:text-sm"
                      />

                      <select
                        value={selectedInviterId}
                        onChange={event => setSelectedInviterId(event.target.value)}
                        aria-label="Seleccionar amigo que invitó"
                        className="h-11 min-w-0 cursor-pointer rounded-md border border-white/10 bg-[#1c1c22] px-3 text-base text-white focus:border-urban-purple focus:outline-none sm:h-10 sm:text-sm"
                      >
                        <option value="">Selecciona al amigo…</option>
                        {inviterOptions.map(option => (
                          <option key={option.id} value={option.id}>
                            {(option.full_name || option.email) + (option.full_name && option.email ? ` (${option.email})` : "")}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openReferralPicker(customer)}
                        className="h-11 cursor-pointer border-white/15 bg-transparent text-xs text-gray-300 hover:bg-white/10 hover:text-white sm:h-9"
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy || !selectedInviterId}
                        onClick={() => void awardReferralBoth(customer)}
                        className="h-11 cursor-pointer bg-urban-purple px-4 text-xs font-bold text-white hover:bg-urban-purple/90 disabled:opacity-40 sm:h-9"
                      >
                        {isBusy ? <RefreshCw className="mr-1.5 size-3.5 animate-spin" /> : <UserRoundPlus className="mr-1.5 size-3.5" />}
                        Dar +2 a ambos
                      </Button>
                    </div>
                  </div>
                )}

                {/* Pie: detalle de regalos previos, referido y/o botones de canje */}
                {(rewardsSummary || readyForReward || customer.referral_stamps > 0 || customer.referral_awarded) && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs text-gray-300">
                      {rewardsSummary && (
                        <span className="inline-flex items-center gap-1.5">
                          <Gift aria-hidden="true" className="size-3.5 text-spray-orange" />
                          Obtenidos: <strong className="text-white">{rewardsSummary}</strong>
                        </span>
                      )}
                      {customer.referral_awarded && (
                        <span className="inline-flex items-center gap-1 text-purple-300">
                          <UserRoundPlus aria-hidden="true" className="size-3.5" />
                          Invitado{inviterRecord ? ` por ${inviterRecord.full_name || inviterRecord.email}` : ""} (+2 aplicado)
                        </span>
                      )}
                      {customer.referral_stamps > 0 && (
                        <span className="inline-flex items-center gap-1 text-electric-blue">
                          <Stamp aria-hidden="true" className="size-3.5" />
                          +{customer.referral_stamps} por referidos
                        </span>
                      )}
                    </div>

                    {readyForReward && (
                      <div className="grid w-full grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
                        {surpriseRewards.map(reward => (
                          <Button
                            key={reward}
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void redeemReward(customer, reward)}
                            className="h-10 cursor-pointer bg-neon-green/20 text-xs font-bold text-neon-green ring-1 ring-neon-green/40 hover:bg-neon-green/30 sm:h-8"
                          >
                            <Gift className="mr-1.5 size-3.5" />
                            Canjear {reward} (reinicia a 0)
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
