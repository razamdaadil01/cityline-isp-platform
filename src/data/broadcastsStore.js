const _SEED = [
  {
    id: 'BC-0001',
    date: '2026-11-10 09:32:14',
    channel: 'SMS',
    templateId: null,
    templateName: 'Festive Offer',
    messageType: 'Promotional',
    message: 'Cityline Networks: 🎉 Festive Special! Upgrade to our premium plans at special rates this season. Limited time offer. Call 022-4567-8900.',
    sentCount: 13,
    skippedDnd: 2,
    skippedNoEmail: 0,
    sentBy: 'Sita Patel',
    recipients: [
      { customerId: 'RES-2026-0001', name: 'Rajan Mehta',    phone: '9876543210', email: 'rajan.mehta@gmail.com', skipped: false },
      { customerId: 'RES-2026-0002', name: 'Priya Sharma',   phone: '9812345678', email: 'priya.sharma@gmail.com', skipped: false },
      { customerId: 'RES-2026-0003', name: 'Suresh Kumar',   phone: '9988776655', email: null, skipped: true, skipReason: 'DND' },
      { customerId: 'RES-2026-0004', name: 'Anita Desai',    phone: '9123456789', email: 'anita.desai@gmail.com', skipped: false },
      { customerId: 'RES-2026-0006', name: 'Deepa Nair',     phone: '9332144556', email: 'deepa.nair@gmail.com', skipped: false },
      { customerId: 'RES-2026-0007', name: 'Rahul Patil',    phone: '9700112233', email: null, skipped: true, skipReason: 'DND' },
      { customerId: 'RES-2026-0008', name: 'Sunita Joshi',   phone: '9180009988', email: null, skipped: false },
      { customerId: 'RES-2026-0009', name: 'Arun Kapoor',    phone: '9855577889', email: 'arun.kapoor@gmail.com', skipped: false },
      { customerId: 'RES-2026-0010', name: 'Kavitha Rao',    phone: '9600123456', email: 'kavitha.rao@gmail.com', skipped: false },
      { customerId: 'RES-2026-0011', name: 'Nitin Bhatt',    phone: '9900156789', email: null, skipped: false },
      { customerId: 'RES-2026-0012', name: 'Meera Gupta',    phone: '9776543210', email: 'meera.gupta@gmail.com', skipped: false },
      { customerId: 'RES-2026-0013', name: 'Sanjay Verma',   phone: '9543210987', email: 'sanjay.verma@gmail.com', skipped: false },
      { customerId: 'RES-2026-0014', name: 'Pooja Menon',    phone: '9123400987', email: 'pooja.menon@gmail.com', skipped: false },
      { customerId: 'RES-2026-0016', name: 'Rekha Shetty',   phone: '9765400123', email: 'rekha.shetty@gmail.com', skipped: false },
      { customerId: 'RES-2026-0025', name: 'Vandana Mishra', phone: '9220067890', email: null, skipped: false },
    ],
  },
  {
    id: 'BC-0002',
    date: '2026-11-18 14:15:42',
    channel: 'WhatsApp',
    templateId: null,
    templateName: 'Planned Maintenance',
    messageType: 'Transactional',
    message: '*Cityline Networks* 🔧 Planned Maintenance\n\nScheduled maintenance on 22 Nov 2026. Brief interruption possible. Apologies for inconvenience.',
    sentCount: 15,
    skippedDnd: 0,
    skippedNoEmail: 0,
    sentBy: 'Admin User',
    recipients: [
      { customerId: 'RES-2026-0001', name: 'Rajan Mehta',    phone: '9876543210', email: 'rajan.mehta@gmail.com', skipped: false },
      { customerId: 'RES-2026-0002', name: 'Priya Sharma',   phone: '9812345678', email: 'priya.sharma@gmail.com', skipped: false },
      { customerId: 'RES-2026-0003', name: 'Suresh Kumar',   phone: '9988776655', email: null, skipped: false },
      { customerId: 'RES-2026-0004', name: 'Anita Desai',    phone: '9123456789', email: 'anita.desai@gmail.com', skipped: false },
      { customerId: 'RES-2026-0006', name: 'Deepa Nair',     phone: '9332144556', email: 'deepa.nair@gmail.com', skipped: false },
      { customerId: 'RES-2026-0007', name: 'Rahul Patil',    phone: '9700112233', email: null, skipped: false },
      { customerId: 'RES-2026-0008', name: 'Sunita Joshi',   phone: '9180009988', email: null, skipped: false },
      { customerId: 'RES-2026-0009', name: 'Arun Kapoor',    phone: '9855577889', email: 'arun.kapoor@gmail.com', skipped: false },
      { customerId: 'RES-2026-0010', name: 'Kavitha Rao',    phone: '9600123456', email: 'kavitha.rao@gmail.com', skipped: false },
      { customerId: 'RES-2026-0011', name: 'Nitin Bhatt',    phone: '9900156789', email: null, skipped: false },
      { customerId: 'RES-2026-0012', name: 'Meera Gupta',    phone: '9776543210', email: 'meera.gupta@gmail.com', skipped: false },
      { customerId: 'RES-2026-0013', name: 'Sanjay Verma',   phone: '9543210987', email: 'sanjay.verma@gmail.com', skipped: false },
      { customerId: 'RES-2026-0014', name: 'Pooja Menon',    phone: '9123400987', email: 'pooja.menon@gmail.com', skipped: false },
      { customerId: 'RES-2026-0016', name: 'Rekha Shetty',   phone: '9765400123', email: 'rekha.shetty@gmail.com', skipped: false },
      { customerId: 'RES-2026-0025', name: 'Vandana Mishra', phone: '9220067890', email: null, skipped: false },
    ],
  },
  {
    id: 'BC-0003',
    date: '2026-11-25 11:08:03',
    channel: 'Email',
    templateId: null,
    templateName: 'Outage Update',
    messageType: 'Transactional',
    message: 'Dear Customer,\n\nA service outage has been reported in your area. Our team is actively working to resolve it.\n\nExpected restoration: 25 Nov 2026 by 6:00 PM\n\nWe sincerely apologize for the inconvenience.\n\nRegards,\nCityline Networks',
    sentCount: 10,
    skippedDnd: 0,
    skippedNoEmail: 5,
    sentBy: 'Admin User',
    recipients: [
      { customerId: 'RES-2026-0001', name: 'Rajan Mehta',    phone: '9876543210', email: 'rajan.mehta@gmail.com', skipped: false },
      { customerId: 'RES-2026-0002', name: 'Priya Sharma',   phone: '9812345678', email: 'priya.sharma@gmail.com', skipped: false },
      { customerId: 'RES-2026-0003', name: 'Suresh Kumar',   phone: '9988776655', email: null, skipped: true, skipReason: 'No email' },
      { customerId: 'RES-2026-0004', name: 'Anita Desai',    phone: '9123456789', email: 'anita.desai@gmail.com', skipped: false },
      { customerId: 'RES-2026-0006', name: 'Deepa Nair',     phone: '9332144556', email: 'deepa.nair@gmail.com', skipped: false },
      { customerId: 'RES-2026-0007', name: 'Rahul Patil',    phone: '9700112233', email: null, skipped: true, skipReason: 'No email' },
      { customerId: 'RES-2026-0008', name: 'Sunita Joshi',   phone: '9180009988', email: null, skipped: true, skipReason: 'No email' },
      { customerId: 'RES-2026-0009', name: 'Arun Kapoor',    phone: '9855577889', email: 'arun.kapoor@gmail.com', skipped: false },
      { customerId: 'RES-2026-0010', name: 'Kavitha Rao',    phone: '9600123456', email: 'kavitha.rao@gmail.com', skipped: false },
      { customerId: 'RES-2026-0011', name: 'Nitin Bhatt',    phone: '9900156789', email: null, skipped: true, skipReason: 'No email' },
      { customerId: 'RES-2026-0012', name: 'Meera Gupta',    phone: '9776543210', email: 'meera.gupta@gmail.com', skipped: false },
      { customerId: 'RES-2026-0013', name: 'Sanjay Verma',   phone: '9543210987', email: 'sanjay.verma@gmail.com', skipped: false },
      { customerId: 'RES-2026-0014', name: 'Pooja Menon',    phone: '9123400987', email: 'pooja.menon@gmail.com', skipped: false },
      { customerId: 'RES-2026-0016', name: 'Rekha Shetty',   phone: '9765400123', email: 'rekha.shetty@gmail.com', skipped: false },
      { customerId: 'RES-2026-0025', name: 'Vandana Mishra', phone: '9220067890', email: null, skipped: true, skipReason: 'No email' },
    ],
  },
  {
    id: 'BC-0004',
    date: '2026-11-29 10:00:17',
    channel: 'Email',
    templateId: null,
    templateName: 'Festive Offer',
    messageType: 'Promotional',
    message: 'Dear Customer,\n\nWe have an exclusive festive offer for you! Upgrade to our premium plans at special rates this season.\n\nThis is a limited time offer. Call 022-4567-8900 to know more.\n\nRegards,\nCityline Networks',
    sentCount: 10,
    skippedDnd: 2,
    skippedNoEmail: 3,
    sentBy: 'Sita Patel',
    recipients: [
      { customerId: 'RES-2026-0001', name: 'Rajan Mehta',    phone: '9876543210', email: 'rajan.mehta@gmail.com', skipped: false },
      { customerId: 'RES-2026-0002', name: 'Priya Sharma',   phone: '9812345678', email: 'priya.sharma@gmail.com', skipped: false },
      { customerId: 'RES-2026-0003', name: 'Suresh Kumar',   phone: '9988776655', email: null, skipped: true, skipReason: 'DND' },
      { customerId: 'RES-2026-0004', name: 'Anita Desai',    phone: '9123456789', email: 'anita.desai@gmail.com', skipped: false },
      { customerId: 'RES-2026-0006', name: 'Deepa Nair',     phone: '9332144556', email: 'deepa.nair@gmail.com', skipped: false },
      { customerId: 'RES-2026-0007', name: 'Rahul Patil',    phone: '9700112233', email: null, skipped: true, skipReason: 'DND' },
      { customerId: 'RES-2026-0008', name: 'Sunita Joshi',   phone: '9180009988', email: null, skipped: true, skipReason: 'No email' },
      { customerId: 'RES-2026-0009', name: 'Arun Kapoor',    phone: '9855577889', email: 'arun.kapoor@gmail.com', skipped: false },
      { customerId: 'RES-2026-0010', name: 'Kavitha Rao',    phone: '9600123456', email: 'kavitha.rao@gmail.com', skipped: false },
      { customerId: 'RES-2026-0011', name: 'Nitin Bhatt',    phone: '9900156789', email: null, skipped: true, skipReason: 'No email' },
      { customerId: 'RES-2026-0012', name: 'Meera Gupta',    phone: '9776543210', email: 'meera.gupta@gmail.com', skipped: false },
      { customerId: 'RES-2026-0013', name: 'Sanjay Verma',   phone: '9543210987', email: 'sanjay.verma@gmail.com', skipped: false },
      { customerId: 'RES-2026-0014', name: 'Pooja Menon',    phone: '9123400987', email: 'pooja.menon@gmail.com', skipped: false },
      { customerId: 'RES-2026-0016', name: 'Rekha Shetty',   phone: '9765400123', email: 'rekha.shetty@gmail.com', skipped: false },
      { customerId: 'RES-2026-0025', name: 'Vandana Mishra', phone: '9220067890', email: null, skipped: true, skipReason: 'No email' },
    ],
  },
]

let _broadcasts = [..._SEED]
let _nextSeq = _SEED.length + 1
const _listeners = []

function notify() { _listeners.forEach(fn => fn([..._broadcasts])) }

export function getBroadcasts() { return [..._broadcasts] }

export function subscribeBroadcasts(fn) {
  _listeners.push(fn)
  return () => { const i = _listeners.indexOf(fn); if (i >= 0) _listeners.splice(i, 1) }
}

export function addBroadcast({ channel, templateId, templateName, messageType, message, recipients, skippedDnd, skippedNoEmail, sentBy }) {
  const record = {
    id: `BC-${String(_nextSeq++).padStart(4, '0')}`,
    date: new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19),
    channel,
    templateId: templateId ?? null,
    templateName: templateName ?? 'Custom',
    messageType: messageType ?? null,
    message,
    sentCount: recipients.filter(r => !r.skipped).length,
    skippedDnd: skippedDnd ?? 0,
    skippedNoEmail: skippedNoEmail ?? 0,
    sentBy: sentBy ?? 'admin@cityline.in',
    recipients,
  }
  _broadcasts = [record, ..._broadcasts]
  notify()
  return record
}
