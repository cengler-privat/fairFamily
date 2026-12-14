import React from 'react';
import {
  Wallet,
  GraduationCap,
  Scissors,
  Utensils,
  Train,
  Car,
  CalendarDays,
  Plane,
  HeartHandshake,
  ShoppingBag,
  Gift,
  BookOpen,
  Music,
  Stethoscope,
  Home,
  Tag,
  PiggyBank,
  ShieldCheck,
  Bike,
  Shirt,
  Smartphone,
  Gamepad2,
  Laptop,
  Award,
  Heart,
  PartyPopper,
  Banknote,
  Bus,
  Briefcase,
  Dumbbell,
  Ticket,
  Camera,
} from 'lucide-react';
import type { BucketItem, SourceItem } from '../types/database';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Wallet,
  GraduationCap,
  Scissors,
  Utensils,
  Train,
  Car,
  CalendarDays,
  Plane,
  HeartHandshake,
  ShoppingBag,
  Gift,
  BookOpen,
  Music,
  Stethoscope,
  Home,
  Tag,
  PiggyBank,
  ShieldCheck,
  Bike,
  Shirt,
  Smartphone,
  Gamepad2,
  Laptop,
  Award,
  Heart,
  PartyPopper,
  Banknote,
  Bus,
  Briefcase,
  Dumbbell,
  Ticket,
  Camera,
};

export const AVAILABLE_ICONS = Object.keys(ICON_MAP);

export const ICON_LABELS: Record<string, string> = {
  Wallet: 'Geldbeutel',
  GraduationCap: 'Bildung',
  Scissors: 'Friseur',
  Utensils: 'Essen',
  Train: 'Bahn',
  Car: 'Auto',
  CalendarDays: 'Kalender',
  Plane: 'Urlaub / Flug',
  HeartHandshake: 'Zuschuss',
  ShoppingBag: 'Einkauf',
  Gift: 'Geschenk',
  BookOpen: 'Bücher',
  Music: 'Musik',
  Stethoscope: 'Gesundheit',
  Home: 'Zuhause',
  Tag: 'Etikett',
  PiggyBank: 'Sparschwein',
  ShieldCheck: 'Vorsorge / Schutz',
  Bike: 'Fahrrad',
  Shirt: 'Kleidung',
  Smartphone: 'Handy',
  Gamepad2: 'Gaming / Freizeit',
  Laptop: 'Laptop / Technik',
  Award: 'Meilenstein / Erfolg',
  Heart: 'Familie / Herz',
  PartyPopper: 'Feier / Geburtstag',
  Banknote: 'Bargeld',
  Bus: 'Bus / ÖPNV',
  Briefcase: 'Ausbildung / Job',
  Dumbbell: 'Sport / Verein',
  Ticket: 'Eintritt / Kino',
  Camera: 'Hobby / Foto',
};

export function CategoryIcon({
  name,
  className = 'w-5 h-5',
}: {
  name: string;
  className?: string;
}) {
  const Icon = ICON_MAP[name] || Tag;
  return <Icon className={className} />;
}

export const DEFAULT_SOURCES: SourceItem[] = [
  { key: 'eltern', label: 'Eltern' },
  { key: 'oma_familie', label: 'Oma / Familie' },
];

export const SOURCE_LABELS: Record<string, string> = {
  eltern: 'Eltern',
  oma_familie: 'Oma / Familie',
};

export const DEFAULT_BUCKETS: BucketItem[] = [
  { key: 'alltag', label: 'Alltag & Konsum' },
  { key: 'meilenstein', label: 'Meilensteine' },
  { key: 'urlaub', label: 'Urlaub' },
  { key: 'vorsorge', label: 'Vorsorge & Sparen' },
  { key: 'foerderung', label: 'Freizeit & Förderung' },
];

export const BUCKET_LABELS: Record<string, string> = {
  alltag: 'Alltag & Konsum',
  meilenstein: 'Meilensteine',
  urlaub: 'Urlaub',
  vorsorge: 'Vorsorge & Sparen',
  foerderung: 'Freizeit & Förderung',
};

export function formatIntervalLabel(intervalMonths: number): string {
  switch (intervalMonths) {
    case 1:
      return 'Monatlich';
    case 3:
      return 'Vierteljährlich';
    case 6:
      return 'Halbjährlich';
    case 12:
      return 'Jährlich';
    default:
      return `Alle ${intervalMonths} Monate`;
  }
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
  }).format(amount);
}

export function formatDateDE(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export function getErrorMessage(err: unknown, fallback = 'Unbekannter Fehler'): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}
