import { supabase } from './supabase';
import type { RecurringRule } from '../types/database';

function monthDiff(fromMonth: string, toMonth: string): number {
  const [fy, fm] = fromMonth.split('-').map(Number);
  const [ty, tm] = toMonth.split('-').map(Number);
  if (!fy || !fm || !ty || !tm) return 0;
  return (ty - fy) * 12 + (tm - fm);
}

export async function executeDueRecurringRules(): Promise<string[]> {
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const todayDay = now.getDate();

  const { data: rules, error } = await supabase
    .from('recurring_rules')
    .select('*')
    .eq('active', true);

  if (error || !rules) {
    return [];
  }

  const dueRules = (rules as RecurringRule[]).filter((rule) => {
    if (rule.last_executed_month === currentMonth) return false;
    if (todayDay < rule.day_of_month) return false;

    const interval = Math.max(1, Number(rule.interval_months) || 1);
    if (interval > 1 && rule.start_month) {
      const diff = monthDiff(rule.start_month, currentMonth);
      if (diff < 0 || diff % interval !== 0) return false;
    }

    return true;
  });

  if (dueRules.length === 0) {
    return [];
  }

  const executedTitles: string[] = [];

  for (const rule of dueRules) {
    const txDate = `${currentMonth}-${String(rule.day_of_month).padStart(2, '0')}`;

    const { error: insertError } = await supabase.from('transactions').insert({
      child_id: rule.child_id,
      category_id: rule.category_id,
      date: txDate,
      source: rule.source,
      payment_method: rule.payment_method ?? null,
      is_in_kind: Boolean(rule.is_in_kind),
      is_gift: Boolean(rule.is_gift),
      quantity: 1,
      unit_price: rule.amount,
      note: rule.title,
      is_recurring_instance: true,
      ai_extracted: false,
    });

    if (!insertError) {
      await supabase
        .from('recurring_rules')
        .update({ last_executed_month: currentMonth })
        .eq('id', rule.id);
      executedTitles.push(rule.title);
    }
  }

  return executedTitles;
}
