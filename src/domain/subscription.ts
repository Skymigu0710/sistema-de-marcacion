export type SubscriptionStatus = "TRIAL" | "ACTIVE" | "PAST_DUE" | "CANCELED";

export type SubscriptionState = {
  status: SubscriptionStatus;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
};

export const GRACE_DAYS = 7;
const DAY = 86400000;

/** Nivel de acceso de la empresa según su suscripción. */
export function accessLevel(s: SubscriptionState, now: Date): "FULL" | "READ_ONLY" | "BLOCKED" {
  switch (s.status) {
    case "ACTIVE":
      // Con pago manual (Yape): si la fecha "pagado hasta" ya pasó más allá de la gracia, queda en solo lectura.
      return s.currentPeriodEnd && now.getTime() > s.currentPeriodEnd.getTime() + GRACE_DAYS * DAY ? "READ_ONLY" : "FULL";
    case "TRIAL":
      return s.trialEndsAt && s.trialEndsAt.getTime() >= now.getTime() ? "FULL" : "READ_ONLY";
    case "PAST_DUE":
      return s.currentPeriodEnd && now.getTime() <= s.currentPeriodEnd.getTime() + GRACE_DAYS * DAY
        ? "FULL"
        : "READ_ONLY";
    case "CANCELED":
      return "BLOCKED";
  }
}

