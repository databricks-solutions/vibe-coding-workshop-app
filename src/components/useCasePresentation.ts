import { Contact, Layers, Megaphone, Package, type LucideIcon } from 'lucide-react';
import type { SelectOption } from '../api/client';
import { iconForUseCase } from './library/theme';

// The native briefs are build instructions. Pair the business outcome with a
// concrete next detail, keeping both independent of the full, editable brief.
const nativeCopy = new Map<string, [summary: string, overview: string]>([
  ['demand_inventory', [
    'Keep shelves stocked without overordering.',
    'Forecast demand for each item by store, then use stock levels and delivery times to recommend order quantities.',
  ]],
  ['commerce_media', [
    'Show brands which ads led to sales.',
    'Create privacy-safe audiences from store and online activity, then measure purchases after an ad campaign.',
  ]],
  ['customer_data_management', [
    'Recognize the same shopper across channels.',
    'Match store, online and loyalty records into one profile, review uncertain matches and track how each customer allows their data to be used.',
  ]],
  ['supply_chain_risk', [
    'Spot late shipments before shelves go empty.',
    'Track purchase orders from vendors to distribution centers and flag deliveries that may arrive late or short.',
  ]],
  ['supplier_collaboration', [
    'Resolve supply gaps with vendors faster.',
    'Share sales, inventory and forecasts in a vendor portal where both sides can follow up on order problems.',
  ]],
  ['maximize_roi', [
    'Find markdowns that protect profit.',
    'Compare pricing, promotion and assortment changes and rank them by expected return.',
  ]],
  ['engage_convert', [
    'Turn more shopping visits into purchases.',
    'Use browsing and purchase history to tailor search results, product suggestions and offers to each shopper.',
  ]],
  ['marketing_growth', [
    'Reach more customers on the same budget.',
    'Connect campaign spending to purchases to decide which audiences and channels to prioritize.',
  ]],
  ['agentic_workforce', [
    'Help store staff answer shoppers faster.',
    'Give associates a copilot that answers product and policy questions, explains stock discrepancies and suggests tasks.',
  ]],
  ['employee_360', [
    'Staff stores for their busiest hours.',
    'Compare shifts with store traffic and sales to spot coverage gaps and coaching needs.',
  ]],

  ['cpg_demand_inventory', [
    'Plan production around what shoppers buy.',
    'Blend retailer sales, shipments and promotions to forecast demand and suggest where to move inventory.',
  ]],
  ['cpg_supply_chain_risk', [
    'Find orders at risk from supply disruptions.',
    'Trace supplier and plant issues through ingredients and packaging to the products and retailers affected.',
  ]],
  ['cpg_supplier_collaboration', [
    'Keep suppliers and manufacturers in sync.',
    'Share forecasts and orders with production partners and track commitments until both sides resolve any gaps.',
  ]],
  ['revenue_growth_mgmt', [
    'See which promotions earn extra profit.',
    'Compare past promotions by product and retailer, then simulate how new prices and offers affect margins.',
  ]],
  ['portfolio_innovation', [
    'Decide which products to grow or retire.',
    'Compare product performance with market trends and consumer feedback to evaluate new launches and refreshes.',
  ]],
  ['retailer_insights', [
    'Spot sales opportunities at each retailer.',
    'Compare product range, pricing, promotions and shelf availability to prepare for account reviews.',
  ]],
  ['shopper_insights', [
    'Learn why shoppers switch channels.',
    'Combine loyalty, panel and online activity data to compare buying patterns across shopper groups.',
  ]],
  ['brand_insights', [
    'See how campaigns affect brand sales.',
    'Compare ad exposure and audience reactions with purchases to decide where to invest next.',
  ]],
  ['cpg_agentic_workforce', [
    'Give sales reps more time with customers.',
    'Create a copilot that summarizes account results, drafts sales plans and answers product questions.',
  ]],
  ['cpg_employee_360', [
    'Find gaps in field team coverage.',
    'Compare team capacity and activity with sales results to decide where to add staff or offer coaching.',
  ]],

  ['booking', [
    'Help guests find and book a stay.',
    'Let hosts list available stays and guests search by filters or in their own words, compare options and book.',
  ]],
  ['autonomous_disruption_response', [
    'Help travelers recover from disruptions.',
    'Detect weather delays and staffing gaps, then coordinate rebooking, crew changes and guest updates.',
  ]],
  ['predictive_maintenance', [
    'Catch equipment problems before a breakdown.',
    'Combine sensor readings with service history to predict failures and plan repairs before guests are affected.',
  ]],
  ['smarter_scheduling', [
    'Match staffing to expected demand.',
    'Forecast workloads and plan shifts around labor rules, crew availability and employee preferences.',
  ]],
  ['realtime_operations_view', [
    'Spot service problems as they happen.',
    'Bring live operations, staffing and guest feedback into one dashboard that flags issues for managers.',
  ]],
  ['dynamic_pricing', [
    'Adjust room and seat prices as demand shifts.',
    'Compare booking pace, competitor rates and local events to recommend when to raise or lower prices.',
  ]],
  ['intelligent_offers_management', [
    'Offer guests perks they are likely to accept.',
    'Use loyalty history and booking details to recommend a package or upgrade that protects margins.',
  ]],
  ['product_channel_development', [
    'Find promising new routes and sales channels.',
    'Estimate demand and compare the costs of selling directly or through partners before investing.',
  ]],
  ['ai_driven_booking', [
    'Let travelers book in their own words.',
    'Turn a trip description into search criteria, check availability and confirm a reservation in the same conversation.',
  ]],
  ['hyper_personalized_marketing', [
    'Tailor messages to each guest’s trip.',
    'Combine booking history, preferences and loyalty activity to choose what to send before, during and after a stay.',
  ]],
  ['agentic_customer_service', [
    'Resolve routine guest requests faster.',
    'Build an agent that answers questions, changes reservations and passes sensitive cases to staff.',
  ]],
  ['airline_crew_workforce', [
    'Balance crew coverage with rest needs.',
    'Review schedules, fatigue signals and training records together to spot staffing and safety concerns.',
  ]],
  ['customer_360_audience_builder', [
    'Find hotel guests likely to book.',
    'Combine guest profiles with local market signals to build and compare audiences for a campaign.',
  ]],
  ['cross_sell_upsell_optimization', [
    'Sell more upgrades before check-in.',
    'Identify upcoming guests likely to spend more, bundle rooms with dining or spa visits and schedule each offer.',
  ]],
  ['personalized_ancillaries_offer', [
    'Fill unused spa and dining slots today.',
    'Match open appointments, tables and room upgrades to guests already on the property and send offers.',
  ]],
  ['custom_loyalty_based_offers', [
    'Keep loyalty members engaged with perks.',
    'Compare offers by membership tier and check the cost of reward points before launching a promotion.',
  ]],

  ['cfo_genie_space', [
    'Get answers about profit and spending.',
    'Ask Genie to compare actual results with budgets and forecasts alongside a monthly finance dashboard.',
  ]],
  ['close_cockpit', [
    'Catch accounting errors before month-end.',
    'Track close tasks and journal entries, then prioritize accounts that need a closer review.',
  ]],
  ['driver_based_forecasting', [
    'See how business changes affect profit.',
    'Test price, sales volume and hiring scenarios against a forecast updated with actual results.',
  ]],
  ['spend_working_capital_agent', [
    'Catch duplicate invoices and early payments.',
    'Have an agent compare invoices with purchase orders and contracts, explain discrepancies and draft fixes for review.',
  ]],
  ['cmo_genie_space', [
    'Find out which campaigns are working.',
    'Ask Genie about spend, audiences and conversions and compare the results in a weekly marketing dashboard.',
  ]],
  ['campaign_cockpit', [
    'Connect campaign spending to revenue.',
    'Compare reach and sales across campaigns and see how different attribution methods assign credit.',
  ]],
  ['marketing_mix_forecast', [
    'Find a better split for your ad budget.',
    'Estimate each channel’s contribution to sales and forecast the impact of moving money between channels.',
  ]],
  ['campaign_agent', [
    'Turn a marketing goal into a campaign draft.',
    'Have an agent define and size the audience, write messages and submit the plan for approval.',
  ]],
  ['coo_genie_space', [
    'Compare service and costs across sites.',
    'Ask Genie about order volumes, capacity and quality alongside a daily operations dashboard.',
  ]],
  ['ops_control_tower', [
    'Spot disruptions before they hit customers.',
    'Monitor activity across sites and estimate how each delay affects orders, costs and service levels.',
  ]],
  ['demand_capacity_forecast', [
    'Plan for capacity shortfalls weeks ahead.',
    'Compare demand forecasts with staffing and equipment by site to decide where to add shifts or move work.',
  ]],
  ['exception_resolution_agent', [
    'Help teams resolve operational issues faster.',
    'Have an agent look up past incidents and playbooks, suggest a fix and draft updates for approval.',
  ]],
  ['chro_genie_space', [
    'Get answers about hiring and retention.',
    'Ask Genie about headcount, engagement and departures while keeping sensitive employee details private.',
  ]],
  ['workforce_cockpit', [
    'Spot early signs of team burnout.',
    'Compare hiring, workload and engagement trends by team to see where employees may need support.',
  ]],
  ['attrition_forecast', [
    'Focus retention efforts where they matter.',
    'Forecast departures by role and team, explore why people leave and estimate the cost of turnover.',
  ]],
  ['talent_mobility_agent', [
    'Find internal candidates by skill, not title.',
    'Match employee skills to open roles, explain each recommendation and draft outreach for recruiter approval.',
  ]],
]);

function isNative(useCase: SelectOption): boolean {
  return !useCase.contribution && (!useCase.provenance || useCase.provenance === 'native');
}

export function pickerIcon(useCase: SelectOption): LucideIcon {
  // Contributed slugs can coincide with a native case in another collection.
  const slug = isNative(useCase) && !Object.hasOwn(Object.prototype, useCase.value) ? useCase.value : '';
  switch (slug) {
    case 'demand_inventory': return Package;
    case 'commerce_media': return Megaphone;
    case 'customer_data_management': return Contact;
  }
  return iconForUseCase({ use_case: slug, use_case_label: useCase.label }, Layers);
}

function key(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

// Read only enough of the brief to find useful prose, skipping Markdown
// structure and repeated titles. Never change the source used by the editor.
function* sentences(source: string, label: string) {
  const title = key(label);
  let inCode = false;
  for (const line of source.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      inCode = !inCode;
      continue;
    }
    if (inCode || /^\s*[#|]/.test(line)) continue;
    let text = line
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>|https?:\/\/\S+/gi, '')
      .replace(/^\s*(?:>\s*)?(?:[-*+•]|\d+[.)])\s+/, '')
      .replace(/[*`~]|(?<!\w)_|_(?!\w)/g, '')
      .replace(/\s+/g, ' ').trim()
      .replace(/^(?:summary|overview|description|outcome)\s*:\s*/i, '');
    if (label && text.toLowerCase().startsWith(label.toLowerCase())) {
      const rest = text.slice(label.length);
      if (/^\s*[:—–-]/.test(rest)) text = rest.replace(/^\s*[:—–-]\s*/, '');
    }
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      const id = key(sentence);
      if (id && id !== title) yield sentence;
    }
  }
}

function shorten(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const phrase = text.split(/[,;:] | [—–] /, 1)[0];
  if (phrase.length >= 24 && phrase.length < limit) return `${phrase}.`;
  const end = text.lastIndexOf(' ', limit - 1);
  return end < 1 ? '' : `${text.slice(0, end).replace(/[,;:—–-]+$/, '')}…`;
}

function* copy(useCase: SelectOption, template: string) {
  const { contribution, description, label, value } = useCase;
  if (contribution?.summary) yield* sentences(contribution.summary, label);
  if (description) yield* sentences(description, label);
  const seed = isNative(useCase) && !description?.trim() ? nativeCopy.get(value) : undefined;
  if (!seed) {
    yield* sentences(template, label);
    return;
  }
  yield seed[0];
  // Prefer a concise authored opening (including a learner's rewrite) over
  // the stock preview. Long instructions still have the curated alternative.
  const opening = sentences(template, label).next().value;
  if (opening && opening.length <= 120 && !/^Create a simple\b/i.test(opening)) yield opening;
  yield seed[1];
}

const CARD_LIMIT = 72;

export function useCaseSummary(useCase: SelectOption, template = ''): string {
  for (const sentence of copy(useCase, template)) {
    const summary = shorten(sentence, CARD_LIMIT);
    if (summary) return summary;
  }
  return 'Define the outcome you want to achieve.';
}

export function useCaseOverview(useCase: SelectOption, template = ''): string {
  let card = '';
  for (const sentence of copy(useCase, template)) {
    const id = key(sentence);
    if (!card && shorten(sentence, CARD_LIMIT)) card = id;
    if (id === card) continue;
    const preview = shorten(sentence, 165);
    if (preview) return preview;
  }
  return 'Customize the brief with the people, data and tasks your app should support.';
}
