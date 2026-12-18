const AVATAR_COLORS = [
  'bg-brand-blue', 'bg-purple-500', 'bg-emerald-500', 'bg-brand-orange',
  'bg-teal-500', 'bg-rose-500', 'bg-indigo-500', 'bg-amber-500',
]

function colorFor(index) {
  return AVATAR_COLORS[index % AVATAR_COLORS.length]
}

function initials(name) {
  return name.trim().split(/\s+/).map(w => w[0].toUpperCase()).slice(0, 2).join('')
}

// Demo-grade "hash" — NOT real cryptographic hashing (no salt, no work
// factor, trivially brute-forceable). It exists only so a plaintext
// password never sits directly in this array / a devtools inspection of a
// user record — the one thing plaintext storage can't do, this can. A real
// app would hash server-side with bcrypt/argon2 and never let the client
// see the algorithm; there's no backend here to do that against, so this
// is a same-shape stand-in, not a security control. See sessionStore.js's
// top-of-file comment for the rest of this demo-grade layer.
export function hashPassword(plain) {
  let hash = 0
  for (let i = 0; i < plain.length; i++) {
    hash = (Math.imul(31, hash) + plain.charCodeAt(i)) | 0
  }
  return `h_${(hash >>> 0).toString(16)}`
}

// `password` holds hashPassword('password123') for every seed user — same
// placeholder credential across all of them, now stored the way
// addUser()/updateUser() store any password (see UserManagement.jsx).
//
// `departmentId` assigns every seed user to one of departmentStore.js's
// INITIAL_DEPARTMENTS by role: DEPT-001 Technical (role='engineer'),
// DEPT-002 Billing (role='billing'), DEPT-003 Support (role='support'),
// DEPT-004 Administration (role='super_admin'/'admin'/'readonly' — grouped
// here rather than under a dedicated department each, and rather than a
// mismatched "HR", since none of them are HR staff).
//
// `branch`/`zone` (role='engineer' users only, for now) were added as
// Phase 1 of the Technician Monitoring Dashboard: these role='engineer'
// records are the chosen canonical Technician entity — they already have
// real login-linked ids and are the only roster referenced elsewhere by id
// (assetRepairStore.js's technicianId). See technicianHelpers.js for the
// lookup layer other code should read technicians through, and
// installationsStore.js/ticketsStore.js for the userId bridge fields that
// link (where a confident match exists) their own separate engineer/
// technician rosters back to these ids.
const INITIAL_USERS = [
  {
    id: 'u1', name: 'Admin User',    email: 'admin@cityline.in',   phone: '9900001111',
    password: hashPassword('password123'),
    role: 'super_admin', status: 'active',
    memberSince: '2022-01-01', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'AD', color: 'bg-navy',
    departmentId: 'DEPT-004',
  },
  {
    id: 'u2', name: 'Anita Sharma',  email: 'anita@cityline.in',   phone: '9087654321',
    password: hashPassword('password123'),
    role: 'admin',       status: 'active',
    memberSince: '2022-11-20', leadsAssigned: 20, followupsTotal: 38,
    initials: 'AS', color: 'bg-brand-orange',
    departmentId: 'DEPT-004',
    salesBranches: ['CNPL-002', 'CNPL-MAR-01', 'CNPL-IND-01', 'CNPL-VE-01'],
  },
  {
    id: 'u3', name: 'Arjun Kumar',   email: 'arjun@cityline.in',   phone: '9876543210',
    password: hashPassword('password123'),
    role: 'engineer',    status: 'active',
    memberSince: '2023-06-01', leadsAssigned: 28, followupsTotal: 45,
    initials: 'AK', color: 'bg-brand-blue',
    branch: 'CNPL-002', zone: 'Andheri West',
    departmentId: 'DEPT-001',
    salesBranches: ['CNPL-001', 'CNPL-WHI-01', 'CNPL-IND-01', 'CNPL-AW-01', 'CNPL-AE-01'],
  },
  {
    id: 'u4', name: 'Preethi Nair',  email: 'preethi@cityline.in', phone: '9876001122',
    password: hashPassword('password123'),
    role: 'support',     status: 'active',
    memberSince: '2023-08-15', leadsAssigned: 12, followupsTotal: 30,
    initials: 'PN', color: 'bg-purple-500',
    departmentId: 'DEPT-003',
    salesBranches: ['CNPL-001', 'CNPL-MAR-01', 'CNPL-NOI-01', 'CNPL-BE-01', 'CNPL-AE-01'],
  },
  {
    id: 'u5', name: 'Suresh Babu',   email: 'suresh@cityline.in',  phone: '9988001133',
    password: hashPassword('password123'),
    role: 'engineer',    status: 'active',
    memberSince: '2024-01-10', leadsAssigned: 15, followupsTotal: 22,
    initials: 'SB', color: 'bg-emerald-500',
    branch: 'CNPL-010', zone: 'Andheri East',
    departmentId: 'DEPT-001',
    salesBranches: ['CNPL-002', 'CNPL-WHI-01', 'CNPL-NOI-01', 'CNPL-GO-01'],
  },
  {
    id: 'u6', name: 'Ravi Menon',    email: 'ravi@cityline.in',    phone: '9845001234',
    password: hashPassword('password123'),
    role: 'billing',     status: 'active',
    memberSince: '2023-03-05', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'RM', color: 'bg-teal-500',
    departmentId: 'DEPT-002',
  },
  {
    id: 'u7', name: 'Deepa Varma',   email: 'deepa@cityline.in',   phone: '9765432100',
    password: hashPassword('password123'),
    role: 'readonly',    status: 'inactive',
    memberSince: '2024-06-01', leadsAssigned: 5,  followupsTotal: 8,
    initials: 'DV', color: 'bg-gray-400',
    departmentId: 'DEPT-004',
  },
  // u8-u10: created to properly back installationsStore.js's FIELD_ENGINEERS
  // eng-002/003/005, which previously collided with u2/u4/u6's names despite
  // those users having unrelated roles (admin/support/billing) — see
  // FIELD_ENGINEERS' own comment. Distinct names from u2/u4/u6 on purpose.
  {
    id: 'u8', name: 'Karan Mehta',    email: 'karan@cityline.in',   phone: '9812345001',
    password: hashPassword('password123'),
    role: 'engineer',    status: 'active',
    memberSince: '2025-02-10', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'KM', color: 'bg-rose-500',
    branch: 'CNPL-005', zone: 'Indiranagar',
    departmentId: 'DEPT-001',
  },
  {
    id: 'u9', name: 'Divya Nambiar',  email: 'divya@cityline.in',   phone: '9812345002',
    password: hashPassword('password123'),
    role: 'engineer',    status: 'active',
    memberSince: '2025-03-18', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'DN', color: 'bg-indigo-500',
    branch: 'CNPL-001', zone: 'Sector 18 Noida',
    departmentId: 'DEPT-001',
  },
  {
    id: 'u10', name: 'Farhan Sheikh', email: 'farhan@cityline.in',  phone: '9812345003',
    password: hashPassword('password123'),
    role: 'engineer',    status: 'active',
    memberSince: '2025-04-22', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'FS', color: 'bg-amber-500',
    branch: 'CNPL-007', zone: 'Whitefield',
    departmentId: 'DEPT-001',
  },
  // u11-u15: created to back ticketsStore.js's TECHNICIAN_PROFILES, which
  // named 5 people never before represented in userStore.js at all (no
  // collision to avoid here — these names were simply never bridged).
  {
    id: 'u11', name: 'Suresh Iyer',   email: 'suresh.iyer@cityline.in', phone: '9812345004',
    password: hashPassword('password123'),
    role: 'engineer',    status: 'active',
    memberSince: '2024-09-01', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'SI', color: 'bg-brand-blue',
    branch: 'CNPL-002', zone: 'Andheri West',
    departmentId: 'DEPT-001',
  },
  {
    id: 'u12', name: 'Prakash Yadav', email: 'prakash@cityline.in',     phone: '9812345005',
    password: hashPassword('password123'),
    role: 'engineer',    status: 'active',
    memberSince: '2024-10-15', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'PY', color: 'bg-purple-500',
    branch: 'CNPL-003', zone: 'Bandra East',
    departmentId: 'DEPT-001',
  },
  {
    id: 'u13', name: 'Manoj Verma',   email: 'manoj@cityline.in',       phone: '9812345006',
    password: hashPassword('password123'),
    role: 'engineer',    status: 'active',
    memberSince: '2024-11-20', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'MV', color: 'bg-emerald-500',
    branch: 'CNPL-004', zone: 'Goregaon',
    departmentId: 'DEPT-001',
  },
  {
    id: 'u14', name: 'Dinesh Kumar',  email: 'dinesh@cityline.in',      phone: '9812345007',
    password: hashPassword('password123'),
    role: 'engineer',    status: 'active',
    memberSince: '2025-01-05', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'DK', color: 'bg-brand-orange',
    branch: 'CNPL-006', zone: 'Versova',
    departmentId: 'DEPT-001',
  },
  {
    id: 'u15', name: 'Vikram Singh',  email: 'vikram@cityline.in',      phone: '9812345008',
    password: hashPassword('password123'),
    role: 'engineer',    status: 'active',
    memberSince: '2025-01-28', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'VS', color: 'bg-teal-500',
    branch: 'CNPL-009', zone: 'Andheri East',
    departmentId: 'DEPT-001',
  },
  // u16-u20: FTTH role-matrix demo users (spec §7.4) — one per new FTTH role.
  {
    id: 'u16', name: 'Rohit Sharma', email: 'rohit@cityline.in', phone: '9812346001',
    password: hashPassword('password123'),
    role: 'ftth_sales', status: 'active',
    memberSince: '2025-04-01', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'RS', color: 'bg-emerald-500',
    departmentId: 'DEPT-004',
  },
  {
    id: 'u17', name: 'Kavya Iyer', email: 'kavya@cityline.in', phone: '9812346002',
    password: hashPassword('password123'),
    role: 'ftth_planner', status: 'active',
    memberSince: '2025-04-01', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'KI', color: 'bg-purple-500',
    departmentId: 'DEPT-001',
  },
  {
    id: 'u18', name: 'Anil Kapoor', email: 'anil@cityline.in', phone: '9812346003',
    password: hashPassword('password123'),
    role: 'ftth_head', status: 'active',
    memberSince: '2025-04-01', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'AK', color: 'bg-navy',
    departmentId: 'DEPT-004',
  },
  {
    id: 'u19', name: 'Neha Verma', email: 'neha.noc@cityline.in', phone: '9812346004',
    password: hashPassword('password123'),
    role: 'ftth_noc', status: 'active',
    memberSince: '2025-04-01', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'NV', color: 'bg-sky-500',
    departmentId: 'DEPT-001',
  },
  {
    id: 'u20', name: 'Sanjay Rao', email: 'sanjay.stores@cityline.in', phone: '9812346005',
    password: hashPassword('password123'),
    role: 'ftth_stores', status: 'active',
    memberSince: '2025-04-01', leadsAssigned: 0,  followupsTotal: 0,
    initials: 'SR', color: 'bg-amber-500',
    departmentId: 'DEPT-004',
  },
]

let _users = [...INITIAL_USERS]
const _listeners = []

export function getUsers() { return _users }

export function getActiveUsers() {
  return _users.filter(u => u.status === 'active')
}

export function addUser(data) {
  const idx = _users.length
  const user = {
    ...data,
    id: `u${Date.now()}`,
    initials: initials(data.name),
    color: colorFor(idx),
    memberSince: new Date().toISOString().split('T')[0],
    leadsAssigned: 0,
    followupsTotal: 0,
    status: data.status ?? 'active',
  }
  _users = [..._users, user]
  _listeners.forEach(fn => fn(_users))
  return user
}

export function updateUser(data) {
  _users = _users.map(u => u.id === data.id ? { ...u, ...data } : u)
  _listeners.forEach(fn => fn(_users))
}

export function subscribeUsers(fn) {
  _listeners.push(fn)
  return () => {
    const i = _listeners.indexOf(fn)
    if (i !== -1) _listeners.splice(i, 1)
  }
}

// Returns active users whose salesBranches includes branchCode — the
// canonical lookup for the Sales Executive dropdown on New Lead / New
// Customer forms, so both use the same userStore-backed list rather than
// each maintaining their own SALES_EXECUTIVES_BY_BRANCH mock.
export function getSalesExecutivesByBranch(branchCode) {
  if (!branchCode) return []
  return _users.filter(u => u.status === 'active' && u.salesBranches?.includes(branchCode))
}
