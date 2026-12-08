import { readFileSync } from 'node:fs';

export const DESIGNS = ['street', 'luxe'];
const templates = Object.fromEntries(DESIGNS.map(n =>
  [n, readFileSync(new URL(`./templates/${n}.html`, import.meta.url), 'utf8')]));

export class ValidationError extends Error {}

const text = (v, label, max, required = false) => {
  const s = String(v ?? '').trim();
  if (required && !s) throw new ValidationError(`${label} is required.`);
  if (s.length > max) throw new ValidationError(`${label} must be ${max} characters or fewer.`);
  return s;
};

export function validate(input = {}) {
  const template = String(input.template ?? '');
  if (!DESIGNS.includes(template)) throw new ValidationError('Choose a template.');
  const email = text(input.email, "Peter's email", 120, true);
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) throw new ValidationError("Peter's email is not a valid address.");
  const services = (Array.isArray(input.services) ? input.services : String(input.services ?? '').split('\n'))
    .map(s => String(s).trim()).filter(Boolean);
  if (services.length > 10) throw new ValidationError('List up to ten services.');
  if (services.some(s => s.length > 60)) throw new ValidationError('Each service must be 60 characters or fewer.');
  return {
    template,
    businessName: text(input.businessName, 'Business name', 80, true),
    serviceArea: text(input.serviceArea, 'Service area', 80, true),
    headline: text(input.headline, 'Headline', 120),
    description: text(input.description, 'Description', 500),
    services,
    email,
  };
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CORE = {
  tint: ['Window tint', /tint/i],
  ppf: ['Paint protection', /paint protection|\bppf\b|clear bra/i],
  ceramic: ['Ceramic coating', /^(?!.*tint).*(ceramic|coating)/i],
  wrap: ['Custom wraps', /wrap/i],
};

// Everything the template shows about the shop. The page script writes it with text nodes, never as HTML.
function shopData(d) {
  const all = !d.services.length;
  const has = Object.fromEntries(Object.entries(CORE).map(([k, [, re]]) => [k, all || d.services.some(s => re.test(s))]));
  const extras = d.services.filter(s => !Object.values(CORE).some(([, re]) => re.test(s)));
  let n = 0;
  const num = Object.fromEntries(Object.keys(CORE).map(k => [k, has[k] ? `0${++n}` : '']));
  const marquee = all ? Object.values(CORE).map(([label]) => label) : d.services;
  const [line1, line2] = d.headline ? [d.headline, '']
    : d.template === 'street' ? ['Built to', 'turn heads.']
    : [has.tint ? 'Tinting' : 'Detailing', 'done right.'];
  return {
    name: d.businessName, area: d.serviceArea, line1, line2,
    description: d.description || `${marquee.slice(0, 4).join(', ')} for drivers in ${d.serviceArea}.`,
    strip: marquee.slice(0, 4).join(' · ').toUpperCase(), marquee,
    tint: has.tint, has, num, extras, hasExtras: extras.length > 0,
    mail: `mailto:${encodeURIComponent(d.email).replace('%40', '@')}?subject=${encodeURIComponent(`Website concept for ${d.businessName}`)}`,
  };
}

export function render(input) {
  const d = validate(input);
  const shop = JSON.stringify(shopData(d)).replace(/</g, '\\u003c');
  return templates[d.template]
    .replace('/*SHOP*/null', () => shop)
    .replace('__TITLE__', () => esc(`${d.businessName} | ${d.serviceArea} | Website concept`));
}
