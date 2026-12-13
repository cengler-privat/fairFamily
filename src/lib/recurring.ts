import { supabase } from './supabase';
import type { RecurringRule } from '../types/database';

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

  const dueRules = (rules as RecurringRule[]).filter(
    (rule) =>
      rule.last_executed_month !== currentMonth &&
      todayDay >= rule.day_of_month
  );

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
      quantity: 1,
      unit_price: rule.amount,
      note: `${rule.title} (Dauerauftrag)`,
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
