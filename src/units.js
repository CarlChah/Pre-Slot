/* What the reader sees: their own money, and feet and pounds or meters and kilograms. Inside, the tool always works in U.S. dollars,
   feet, inches and pounds, and everything is converted on its way to the screen. So switching never changes a plan, and an amount
   somebody types in is kept as typed. */
const UNITS = (() => {
  // What one U.S. dollar buys: the average of November 2026 from the Federal Reserve's G.5 release, which gives some of them the other way around.
  const SOURCE = 'https://www.federalreserve.gov/releases/g5/current/', MONTH = 'November 2026';
  const MONEY = { USD: ['$', 1, 'US dollar'], EUR: ['€', 1 / 1.1055, 'Euro'], GBP: ['£', 1 / 1.3236, 'British pound'], CAD: ['CA$', 1.4202, 'Canadian dollar'], MXN: ['MX$', 18.8983, 'Mexican peso'], AUD: ['A$', 1 / .6779, 'Australian dollar'], BRL: ['R$', 5.6744, 'Brazilian real'], CHF: ['CHF ', .8316, 'Swiss franc'], DKK: ['DKK ', 6.762, 'Danish krone'], INR: ['INR ', 93.63, 'Indian rupee'], JPY: ['¥', 158.9532, 'Japanese yen'], NOK: ['NOK ', 9.5961, 'Norwegian krone'], NZD: ['NZ$', 1 / .5531, 'New Zealand dollar'], SEK: ['SEK ', 10.0497, 'Swedish krona'], SGD: ['S$', 1.2861, 'Singapore dollar'], ZAR: ['ZAR ', 16.9871, 'South African rand'] };
  const num = (n, d = 0) => Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), whole = x => Math.abs(x - Math.round(x)) < .005;
  const M2 = .09290304, U = { cur: 'USD', metric: false, SOURCE, MONTH, MONEY };
  U.use = ({ cur, metric } = {}) => { U.cur = Object.hasOwn(MONEY, cur) ? cur : 'USD'; U.metric = metric === true; [U.sign, U.rate] = MONEY[U.cur]; U.mark = U.sign.trim(); U.home = U.cur === 'USD';
    U.k = U.metric ? { in: 2.54, ft: .3048, lb: .45359237, area: M2 } : { in: 1, ft: 1, lb: 1, area: 1 }; U.k.money = U.rate; U.k.rent = U.rate / U.k.area;   // times what is stored, to show it
    U.name = U.metric ? { in: 'cm', ft: 'm', lb: 'kg', area: 'm²', aSqft: 'a m²', sqft: 'square meters' } : { in: 'in', ft: 'ft', lb: 'lb', area: 'sq ft', aSqft: 'a square foot', sqft: 'square feet' }; return U; };
  const put = v => isFinite(v) ? `${v < 0 ? '−' : ''}${U.sign}${num(Math.abs(v))}` : '–';
  U.money = usd => put(Math.round(usd * U.rate) || 0);
  U.near = (usd, to = 100) => put(Math.round(usd * U.rate / to) * to || 0);   // to the nearest hundred
  U.price = (v, k = 'money') => { const x = v * U.k[k]; return U.sign + num(x, whole(x) ? 0 : 2); };   // an hour of work, a square foot of rent
  U.input = (v, k) => !k || U.k[k] === 1 ? v : +(v * U.k[k]).toFixed(k !== 'money' && k !== 'rent' ? 1 : v * U.k[k] < 100 ? 2 : 0);   // in a field: what somebody typed comes back as typed
  U.high = (inches, d = 0) => `${num(inches * U.k.in, d)} ${U.metric ? 'cm' : 'inches'}`; U.inch = (inches, d = 0) => `${num(inches * U.k.in, d)} ${U.name.in}`;
  U.size = (...list) => `${list.map(v => { const x = v * U.k.in; return num(x, Math.abs(x - Math.round(x)) < .05 ? 0 : 1); }).join(' × ')} ${U.name.in}`;
  U.wt = lb => { const x = lb * U.k.lb; return `${num(x, Math.abs(x - Math.round(x)) < .05 ? 0 : 1)} ${U.name.lb}`; };
  U.far = ft => { const x = ft * U.k.ft; return `${num(x, U.metric && x < 20 && !whole(x) ? 1 : 0)} ${U.name.ft}`; };
  U.miles = ft => { const x = U.metric ? ft * .0003048 : ft / 5280, t = num(x, x < 10 ? 1 : 0); return `${t} ${U.metric ? 'km' : t === '1.0' ? 'mile' : 'miles'}`; };
  U.area = sqft => U.metric ? `${num(Math.round(sqft * M2 / 10) * 10)} m²` : `${num(Math.round(sqft / 100) * 100)} sq ft`;
  U.cube = cuft => U.metric ? `${num(cuft * 28.3168, cuft < .35 ? 1 : 0)} liters` : `${num(cuft, 1)} cu ft`;
  return U.use();
})();
if (typeof module !== 'undefined') module.exports = UNITS;
