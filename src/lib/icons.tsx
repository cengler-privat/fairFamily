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
} from 'lucide-react';
import type { CategoryBucket, TransactionSource } from '../types/database';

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
};

export const AVAILABLE_ICONS = Object.keys(ICON_MAP);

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

export const SOURCE_LABELS: Record<TransactionSource, string> = {
  eltern: 'Eltern',
  oma_familie: 'Oma / Familie',
  sachwert: 'Sachwert',
};

export const BUCKET_LABELS: Record<CategoryBucket, string> = {
  alltag: 'Alltag & Konsum',
  meilenstein: 'Meilensteine',
  urlaub: 'Urlaub',
};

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
