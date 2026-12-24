// Gebruik: npm run plan -- <e-mailadres van de beheerder> <proef|team|stad>
import { get, run } from '../server/db.js';
import { PLANS } from '../shared/types.js';
const [mail, plan] = process.argv.slice(2);
const u = mail && get('SELECT org FROM users WHERE email = ?', mail.toLowerCase());
if (!u || !Object.hasOwn(PLANS, plan ?? '')) { console.error('Gebruik: npm run plan -- <e-mailadres> <' + Object.keys(PLANS).join('|') + '>'); process.exit(1); }
run('UPDATE orgs SET plan = ? WHERE id = ?', plan, u.org);
console.log(`Abonnement is nu ${PLANS[plan].label} (tot ${PLANS[plan].devices} apparaten).`);
