import { getLeads, saveLead } from './leadsStore'
import { addCustomer } from './customersData'
import { buildCustomerFromLead } from './leadConversion'
import { getFeasibilityRequests } from './feasibilityStore'
import { getPPPoEId, getAppPassword, applyPattern, buildCredentialTokens } from './customerTypes'
import { logAudit } from './auditLogStore'

// userId bridges each entry to userStore.js's canonical Technician roster
// (role='engineer' users — see that file's INITIAL_USERS comment).
//
// eng-002/003/005 originally collided with real userStore.js users of the
// same name but a DIFFERENT role (u4 Preethi Nair/support, u2 Anita Sharma/
// admin, u6 Ravi Menon/billing) — bridging to them would have been
// inventing a match, not finding one. Resolved by creating 3 new,
// distinctly-named engineer-role users (u8/u9/u10) to properly back these
// entries instead, and renaming this list's own name/initials/color to
// match — so this roster's display identity and its canonical userId now
// agree, rather than quietly pointing a "Preethi Nair" label at someone
// else. Every job record below and in assignmentStore.js/
// userAssignmentStore.js/assetStore.js/purchaseStore.js that referenced
// eng-002/003/005 by the old (colliding) name was updated to match.
export const FIELD_ENGINEERS = [
  { id: 'eng-001', name: 'Arjun Kumar',   initials: 'AK', color: 'bg-brand-blue',   userId: 'u3'  },
  { id: 'eng-002', name: 'Karan Mehta',   initials: 'KM', color: 'bg-rose-500',     userId: 'u8'  },
  { id: 'eng-003', name: 'Divya Nambiar', initials: 'DN', color: 'bg-indigo-500',   userId: 'u9'  },
  { id: 'eng-004', name: 'Suresh Babu',   initials: 'SB', color: 'bg-teal-500',     userId: 'u5'  },
  { id: 'eng-005', name: 'Farhan Sheikh', initials: 'FS', color: 'bg-amber-500',    userId: 'u10' },
]

export const INSTALLATION_TEAMS = [
  'Team Alpha', 'Team Beta', 'Team Gamma', 'Team Delta', 'Team Sigma',
]

export const INST_BRANCHES = [
  'CNPL-001','CNPL-002','CNPL-003','CNPL-004','CNPL-005',
  'CNPL-006','CNPL-007','CNPL-008','CNPL-009','CNPL-010','CNPL-011',
]

// Status: Scheduled | Assigned | Hardware Collection Pending | Dispatched | Completed | Rescheduled | Cancelled | In Progress
const INIT_INSTALLATIONS = [
  {
    id: 'INS-001', leadId: 'LD-215',
    customerName: 'Ramesh Nair',        customerPhone: '9876001890', mobile: '9876001890',
    address: '12, Brigade Road',        area: 'Koramangala', locality: 'Koramangala 5th Block', city: 'Bangalore', pincode: '560001',
    plan: '100 Mbps Monthly (FTTH)',
    slotDate: '2026-06-05', slotTime: '10:00', slot: 'Morning',
    assignedTeam: 'Team Alpha',
    engineerId: 'eng-001', engineerName: 'Arjun Kumar, Karan Mehta, Suresh Babu',
    branch: 'CNPL-010', createdBy: 'Ravi Patel', priority: 'High',
    status: 'Scheduled',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'Drop Wire (m)', qty: 50 }],
    wireRequired: true,
    wires: [{ name: 'Ethernet Cat6 (m)', qty: 20 }],
    notes: 'Customer prefers morning slot. Building access on ground floor.',
    createdAt: '2026-05-22',
    timeline: [
      { status: 'Scheduled', date: '2026-05-22', by: 'System', note: 'Installation scheduled' },
    ],
  },
  {
    id: 'INS-002', leadId: null,
    customerName: 'Sridhar Rao',        customerPhone: '9845021345', mobile: '9845021345',
    address: '45, MG Road',             area: 'MG Road', locality: 'MG Road 2nd Stage', city: 'Bangalore', pincode: '560001',
    plan: '50 Mbps Monthly (FTTH)',
    slotDate: '2026-06-05', slotTime: '14:30', slot: 'Afternoon',
    assignedTeam: 'Team Beta',
    engineerId: 'eng-004', engineerName: 'Suresh Babu',
    branch: 'CNPL-003', createdBy: 'Neha Gupta', priority: 'Medium',
    status: 'Assigned',
    hardwareRequired: false, hardware: [],
    wireRequired: false, wires: [],
    notes: '',
    createdAt: '2026-06-01',
    timeline: [
      { status: 'Scheduled', date: '2026-06-01', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-06-01', by: 'Admin',  note: 'Assigned to Suresh Babu — Team Beta' },
    ],
  },
  {
    id: 'INS-003', leadId: null,
    customerName: 'Kavya Reddy',        customerPhone: '9876543211', mobile: '9876543211',
    address: '78, 100ft Road',          area: 'Indiranagar', locality: 'Indiranagar HAL 2nd Stage', city: 'Bangalore', pincode: '560038',
    plan: '100 Mbps Monthly (FTTH)',
    slotDate: '2026-06-06', slotTime: '09:30', slot: 'Morning',
    assignedTeam: 'Team Gamma',
    engineerId: 'eng-002', engineerName: 'Karan Mehta',
    branch: 'CNPL-005', createdBy: 'Salim Khan', priority: 'High',
    status: 'Hardware Collection Pending',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'Wall Mount Bracket', qty: 1 }],
    wireRequired: false, wires: [],
    notes: '',
    createdAt: '2026-06-01',
    timeline: [
      { status: 'Scheduled', date: '2026-06-01', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-06-01', by: 'Admin',  note: 'Assigned to Karan Mehta' },
      { status: 'Hardware Collection Pending', date: '2026-06-02', by: 'Admin', note: 'Moved to hardware collection' },
    ],
  },
  {
    id: 'INS-004', leadId: null,
    customerName: 'Venkat Subramaniam', customerPhone: '9988001145', mobile: '9988001145',
    address: '23, Whitefield Main Road', area: 'Whitefield', locality: 'Whitefield Hope Farm', city: 'Bangalore', pincode: '560066',
    plan: '200 Mbps Quarterly (FTTH)',
    slotDate: '2026-06-06', slotTime: '13:00', slot: 'Afternoon',
    assignedTeam: 'Team Alpha',
    engineerId: 'eng-005', engineerName: 'Farhan Sheikh',
    branch: 'CNPL-007', createdBy: 'Pooja Mehta', priority: 'Medium',
    status: 'Dispatched',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'Wall Mount Bracket', qty: 1 }, { name: 'POE Switch', qty: 1 }],
    wireRequired: true,
    wires: [{ name: 'Drop Wire (m)', qty: 30 }],
    notes: 'High-rise building, cable from 12th floor.',
    createdAt: '2026-06-01',
    timeline: [
      { status: 'Scheduled',                  date: '2026-06-01', by: 'System', note: '' },
      { status: 'Assigned',                   date: '2026-06-01', by: 'Admin',  note: '' },
      { status: 'Hardware Collection Pending', date: '2026-06-02', by: 'Admin', note: '' },
      { status: 'Dispatched',                 date: '2026-06-03', by: 'Admin',  note: 'Hardware collected, team dispatched' },
    ],
  },
  {
    id: 'INS-005', leadId: null,
    customerName: 'Preeti Agarwal',     customerPhone: '9012345678', mobile: '9012345678',
    address: '11, Sector 2',            area: 'HSR Layout', locality: 'HSR Layout Sector 2', city: 'Bangalore', pincode: '560102',
    plan: '500 Mbps Half Yearly (FTTH)',
    slotDate: '2026-06-03', slotTime: '10:00', slot: 'Morning',
    assignedTeam: 'Team Delta',
    engineerId: 'eng-001', engineerName: 'Arjun Kumar',
    branch: 'CNPL-002', createdBy: 'Anil Sharma', priority: 'Low',
    status: 'Completed',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'Wall Mount Bracket', qty: 1 }],
    wireRequired: true,
    wires: [{ name: 'Drop Wire (m)', qty: 30 }, { name: 'Ethernet Cat6 (m)', qty: 15 }],
    notes: 'Installation completed. Customer satisfied.',
    createdAt: '2026-06-01',
    timeline: [
      { status: 'Scheduled',                  date: '2026-06-01', by: 'System',       note: '' },
      { status: 'Assigned',                   date: '2026-06-01', by: 'Admin',        note: '' },
      { status: 'Hardware Collection Pending', date: '2026-06-02', by: 'Admin',       note: '' },
      { status: 'Dispatched',                 date: '2026-06-02', by: 'Admin',        note: '' },
      { status: 'Completed',                  date: '2026-06-03', by: 'Arjun Kumar', note: 'Installation completed successfully' },
    ],
  },
  {
    id: 'INS-006', leadId: null,
    customerName: 'Amit Sharma',        customerPhone: '9876543210', mobile: '9876543210',
    address: 'Sector 18',               area: 'Noida', locality: 'Sector 18 Noida', city: 'Noida', pincode: '201301',
    plan: '100 Mbps Monthly (FTTH)',
    slotDate: '2026-06-08', slotTime: '17:00', slot: 'Evening',
    assignedTeam: 'Team Beta',
    engineerId: 'eng-003', engineerName: 'Divya Nambiar',
    branch: 'CNPL-001', createdBy: 'Salim Khan', priority: 'Medium',
    status: 'Rescheduled',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'Wall Mount Bracket', qty: 1 }],
    wireRequired: false, wires: [],
    notes: 'Customer not available on 5 June. Rescheduled to 8 June.',
    createdAt: '2026-06-04',
    timeline: [
      { status: 'Scheduled',   date: '2026-06-04', by: 'System', note: '' },
      { status: 'Assigned',    date: '2026-06-04', by: 'Admin',  note: '' },
      { status: 'Rescheduled', date: '2026-06-05', by: 'Admin',  note: 'Customer not available — rescheduled to 8 June' },
    ],
    rescheduleReason: 'Customer Not Available',
    rescheduleRemarks: 'Customer called and said not available on 5 June.',
  },
  {
    id: 'INS-007', leadId: null,
    customerName: 'Sunita Rao',         customerPhone: '9812345678', mobile: '9812345678',
    address: 'Indiranagar',             area: 'Indiranagar', locality: 'Indiranagar 12th Main', city: 'Bangalore', pincode: '560038',
    plan: '200 Mbps Quarterly (FTTH)',
    slotDate: '2026-06-04', slotTime: '16:30', slot: 'Evening',
    assignedTeam: 'Team Sigma',
    engineerId: 'eng-004', engineerName: 'Suresh Babu',
    branch: 'CNPL-006', createdBy: 'Ravi Patel', priority: 'Low',
    status: 'Cancelled',
    hardwareRequired: false, hardware: [],
    wireRequired: false, wires: [],
    notes: 'Customer cancelled — moved to competitor.',
    createdAt: '2026-06-04',
    timeline: [
      { status: 'Scheduled',  date: '2026-06-04', by: 'System', note: '' },
      { status: 'Assigned',   date: '2026-06-04', by: 'Admin',  note: '' },
      { status: 'Cancelled',  date: '2026-06-04', by: 'Admin',  note: 'Customer requested cancellation' },
    ],
  },
  {
    id: 'INS-008', leadId: null,
    customerName: 'Rajiv Malhotra',     customerPhone: '9845678901', mobile: '9845678901',
    address: 'Koramangala',             area: 'Koramangala', locality: 'Koramangala 3rd Block', city: 'Bangalore', pincode: '560034',
    plan: '500 Mbps Half Yearly (FTTH)',
    slotDate: '2026-06-03', slotTime: '14:00', slot: 'Afternoon',
    assignedTeam: 'Team Gamma',
    engineerId: 'eng-005', engineerName: 'Farhan Sheikh',
    branch: 'CNPL-004', createdBy: 'Pooja Mehta', priority: 'High',
    status: 'Completed',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'POE Switch', qty: 1 }],
    wireRequired: true,
    wires: [{ name: 'Drop Wire (m)', qty: 25 }],
    notes: 'Completed on time.',
    createdAt: '2026-06-04',
    timeline: [
      { status: 'Scheduled',                  date: '2026-06-02', by: 'System',     note: '' },
      { status: 'Assigned',                   date: '2026-06-02', by: 'Admin',      note: '' },
      { status: 'Hardware Collection Pending', date: '2026-06-02', by: 'Admin',     note: '' },
      { status: 'Dispatched',                 date: '2026-06-03', by: 'Admin',      note: '' },
      { status: 'Completed',                  date: '2026-06-03', by: 'Farhan Sheikh', note: 'Completed on time' },
    ],
  },
  {
    id: 'INS-009', leadId: null,
    customerName: 'Meena Pillai',       customerPhone: '9901234567', mobile: '9901234567',
    address: 'Sector 62',               area: 'Noida', locality: 'Sector 62 Noida', city: 'Noida', pincode: '201309',
    plan: '100 Mbps Monthly (FTTH)',
    slotDate: '2026-06-05', slotTime: '11:30', slot: 'Morning',
    assignedTeam: 'Team Alpha',
    engineerId: 'eng-001', engineerName: 'Arjun Kumar',
    branch: 'CNPL-001', createdBy: 'Neha Gupta', priority: 'High',
    status: 'Dispatched',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'Wall Mount Bracket', qty: 1 }],
    wireRequired: true,
    wires: [{ name: 'Ethernet Cat6 (m)', qty: 10 }],
    notes: '',
    createdAt: '2026-06-04',
    timeline: [
      { status: 'Scheduled',                  date: '2026-06-04', by: 'System', note: '' },
      { status: 'Assigned',                   date: '2026-06-04', by: 'Admin',  note: '' },
      { status: 'Hardware Collection Pending', date: '2026-06-04', by: 'Admin', note: '' },
      { status: 'Dispatched',                 date: '2026-06-05', by: 'Admin',  note: 'Team dispatched' },
    ],
  },
  {
    id: 'INS-010', leadId: null,
    customerName: 'Vikash Gupta',       customerPhone: '9823456789', mobile: '9823456789',
    address: 'Whitefield',              area: 'Whitefield', locality: 'Whitefield ITPL Road', city: 'Bangalore', pincode: '560066',
    plan: '50 Mbps Monthly (FTTH)',
    slotDate: '2026-06-07', slotTime: '18:00', slot: 'Evening',
    assignedTeam: 'Team Delta',
    engineerId: 'eng-002', engineerName: 'Karan Mehta',
    branch: 'CNPL-008', createdBy: 'Anil Sharma', priority: 'Low',
    status: 'Scheduled',
    hardwareRequired: false, hardware: [],
    wireRequired: false, wires: [],
    notes: '',
    createdAt: '2026-06-04',
    timeline: [
      { status: 'Scheduled', date: '2026-06-04', by: 'System', note: 'Installation scheduled' },
    ],
  },
  {
    // Added so Assign to Engineer's seed data (assignmentStore.js) has a
    // fourth real, branch-matched Work Order to issue hardware against —
    // reuses an existing engineer (Suresh Babu) and an existing store
    // branch (CNPL-001) rather than inventing either.
    id: 'INS-011', leadId: null,
    customerName: 'Deepak Iyer',        customerPhone: '9845112233', mobile: '9845112233',
    address: '5, Residency Road',       area: 'Residency Road', locality: 'Residency Road', city: 'Bangalore', pincode: '560025',
    plan: '200 Mbps Quarterly (FTTH)',
    slotDate: '2026-08-11', slotTime: '10:30', slot: 'Morning',
    assignedTeam: 'Team Sigma',
    engineerId: 'eng-004', engineerName: 'Suresh Babu',
    branch: 'CNPL-001', createdBy: 'Neha Gupta', priority: 'Medium',
    status: 'Dispatched',
    hardwareRequired: true,
    hardware: [{ name: 'Patch Cord (LC-LC, 5m)', qty: 10 }],
    wireRequired: false, wires: [],
    notes: 'Uplink patch cords for rack termination.',
    createdAt: '2026-08-10',
    timeline: [
      { status: 'Scheduled', date: '2026-08-10', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-08-10', by: 'Admin',  note: '' },
      { status: 'Dispatched', date: '2026-08-11', by: 'Admin', note: 'Team dispatched' },
    ],
  },
  // ── Fully-connected Andheri Store (CNPL-002) demo trio ──────────────────
  // Gives Assign to Engineer one branch (CNPL-002) where the whole wizard
  // can be walked start to finish with zero blank/empty states: 3 real
  // Installation Work Orders, each with a completed Assign Team step
  // (engineerName set) and not yet issued any hardware, a team of 2 real
  // existing engineers (Karan Mehta, Arjun Kumar) on all
  // three so EITHER engineer sees all three as assignable, and a hardware/
  // wire requirement built entirely from products with real Confirmed
  // stock at Andheri Store (STR-002): ONT Device (serial-tracked, PUR-000005),
  // WiFi Router + Wall Mount Bracket (PUR-000006), Drop Wire (PUR-000004's
  // drum, 470m free after ASG-000001's 30m). See purchaseStore.js's
  // PUR-000005/PUR-000006 for the matching stock this requires.
  {
    id: 'INS-012', leadId: null,
    customerName: 'Ananya Krishnan',    customerPhone: '9845223311', mobile: '9845223311',
    address: '22, Church Street',       area: 'Church Street', locality: 'Church Street', city: 'Bangalore', pincode: '560001',
    plan: '100 Mbps Monthly (FTTH)',
    slotDate: '2026-08-24', slotTime: '10:00', slot: 'Morning',
    assignedTeam: 'Team Alpha',
    engineerId: 'eng-002', engineerName: 'Karan Mehta, Arjun Kumar',
    branch: 'CNPL-002', createdBy: 'Neha Gupta', priority: 'Medium',
    status: 'Hardware Collection Pending',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'Wall Mount Bracket', qty: 1 }],
    wireRequired: true,
    wires: [{ name: 'Drop Wire (m)', qty: 20 }],
    notes: '',
    createdAt: '2026-08-23',
    timeline: [
      { status: 'Scheduled', date: '2026-08-23', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-08-23', by: 'Admin',  note: 'Assigned to Karan Mehta, Arjun Kumar — Team Alpha' },
      { status: 'Hardware Collection Pending', date: '2026-08-23', by: 'Admin', note: '' },
    ],
  },
  {
    id: 'INS-013', leadId: null,
    customerName: 'Rohit Bhatia',       customerPhone: '9845223312', mobile: '9845223312',
    address: '8, Brigade Road',         area: 'Brigade Road', locality: 'Brigade Road', city: 'Bangalore', pincode: '560025',
    plan: '200 Mbps Quarterly (FTTH)',
    slotDate: '2026-08-25', slotTime: '13:00', slot: 'Afternoon',
    assignedTeam: 'Team Alpha',
    engineerId: 'eng-002', engineerName: 'Karan Mehta, Arjun Kumar',
    branch: 'CNPL-002', createdBy: 'Neha Gupta', priority: 'Medium',
    status: 'Hardware Collection Pending',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'WiFi Router', qty: 1 }],
    wireRequired: true,
    wires: [{ name: 'Drop Wire (m)', qty: 25 }],
    notes: '',
    createdAt: '2026-08-24',
    timeline: [
      { status: 'Scheduled', date: '2026-08-24', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-08-24', by: 'Admin',  note: 'Assigned to Karan Mehta, Arjun Kumar — Team Alpha' },
      { status: 'Hardware Collection Pending', date: '2026-08-24', by: 'Admin', note: '' },
    ],
  },
  {
    id: 'INS-014', leadId: null,
    customerName: 'Sneha Kulkarni',     customerPhone: '9845223313', mobile: '9845223313',
    address: '15, Cunningham Road',     area: 'Cunningham Road', locality: 'Cunningham Road', city: 'Bangalore', pincode: '560052',
    plan: '500 Mbps Half Yearly (FTTH)',
    slotDate: '2026-08-26', slotTime: '11:00', slot: 'Morning',
    assignedTeam: 'Team Alpha',
    engineerId: 'eng-002', engineerName: 'Karan Mehta, Arjun Kumar',
    branch: 'CNPL-002', createdBy: 'Neha Gupta', priority: 'High',
    status: 'Hardware Collection Pending',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'Wall Mount Bracket', qty: 1 }, { name: 'WiFi Router', qty: 1 }],
    wireRequired: true,
    wires: [{ name: 'Drop Wire (m)', qty: 15 }],
    notes: '',
    createdAt: '2026-08-25',
    timeline: [
      { status: 'Scheduled', date: '2026-08-25', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-08-25', by: 'Admin',  note: 'Assigned to Karan Mehta, Arjun Kumar — Team Alpha' },
      { status: 'Hardware Collection Pending', date: '2026-08-25', by: 'Admin', note: '' },
    ],
  },
  // ── Two already-completed Andheri installs, added to demonstrate the
  // engineer -> user handoff status (see assignmentStore.js's ASG-000005/
  // ASG-000006 and userAssignmentStore.js's seed) — Assignments.jsx's line-
  // level status can only ever show 'Assigned to User' for a serial-tracked
  // line, and ONT Device is the only serial-tracked product today, so a
  // second/third demo of that status needs its own completed Work Orders.
  // Both reuse existing Andheri-branch engineers (no new engineer invented)
  // and draw ONT serials already Available at Andheri Store from
  // PUR-000003 (ZTE-ONT-2026-0002/0003 — the two left over after
  // ASG-000001 used 0001), not the serials PUR-000005 reserved for
  // INS-012/013/014's own separate demo.
  {
    id: 'INS-015', leadId: null,
    customerName: 'Kavita Rao', customerPhone: '9845667788', mobile: '9845667788',
    address: '9, Linking Road', area: 'Linking Road', locality: 'Linking Road', city: 'Mumbai', pincode: '400050',
    plan: '100 Mbps Monthly (FTTH)',
    slotDate: '2026-08-05', slotTime: '11:00', slot: 'Morning',
    assignedTeam: 'Team Alpha',
    engineerId: 'eng-002', engineerName: 'Karan Mehta',
    branch: 'CNPL-002', createdBy: 'Neha Gupta', priority: 'Medium',
    status: 'Completed',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }],
    wireRequired: false, wires: [],
    notes: 'Installation completed. Customer satisfied.',
    createdAt: '2026-08-03',
    timeline: [
      { status: 'Scheduled', date: '2026-08-03', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-08-03', by: 'Admin',  note: '' },
      { status: 'Completed', date: '2026-08-05', by: 'Karan Mehta', note: 'Installation completed successfully' },
    ],
  },
  {
    id: 'INS-016', leadId: null,
    customerName: 'Manoj Deshmukh', customerPhone: '9845667799', mobile: '9845667799',
    address: '14, SV Road', area: 'SV Road', locality: 'SV Road', city: 'Mumbai', pincode: '400058',
    plan: '200 Mbps Quarterly (FTTH)',
    slotDate: '2026-08-07', slotTime: '14:00', slot: 'Afternoon',
    assignedTeam: 'Team Delta',
    engineerId: 'eng-001', engineerName: 'Arjun Kumar',
    branch: 'CNPL-002', createdBy: 'Anil Sharma', priority: 'Medium',
    status: 'Completed',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }],
    wireRequired: false, wires: [],
    notes: 'Installation completed. Customer satisfied.',
    createdAt: '2026-08-05',
    timeline: [
      { status: 'Scheduled', date: '2026-08-05', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-08-05', by: 'Admin',  note: '' },
      { status: 'Completed', date: '2026-08-07', by: 'Arjun Kumar', note: 'Installation completed successfully' },
    ],
  },
  // ── Engineer incentive demo installations (Batch 2D) ─────────────────────
  // These use TECHNICIAN names (ticketsStore roster), not FIELD_ENGINEER names
  {
    id: 'INS-017', leadId: null,
    customerName: 'Ramakant Bhosale', customerPhone: '9200200001', mobile: '9200200001',
    address: '5, Pushpa Nagar', area: 'Versova', locality: 'Versova', city: 'Mumbai', pincode: '400061',
    plan: 'FTTH 100Mbps Monthly',
    slotDate: '2026-11-08', slotTime: '10:00', slot: 'Morning',
    assignedTeam: 'Team A',
    engineerId: null, engineerName: 'Manoj Verma',
    branch: 'CNPL-001', createdBy: 'Admin User', priority: 'Medium',
    status: 'Completed',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'Router', qty: 1 }],
    wireRequired: true, wires: ['25m Drop Wire'],
    notes: 'First installation in Versova micro-zone.',
    createdAt: '2026-11-05',
    timeline: [
      { status: 'Scheduled', date: '2026-11-05', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-11-06', by: 'Admin',  note: '' },
      { status: 'Completed', date: '2026-11-08', by: 'Manoj Verma', note: 'Installation completed' },
    ],
  },
  {
    id: 'INS-018', leadId: null,
    customerName: 'Sudha Pillai', customerPhone: '9200200002', mobile: '9200200002',
    address: '12, Lokhandwala Complex', area: 'Lokhandwala', locality: 'Lokhandwala', city: 'Mumbai', pincode: '400053',
    plan: 'FTTH 200Mbps Monthly',
    slotDate: '2026-11-20', slotTime: '14:00', slot: 'Afternoon',
    assignedTeam: 'Team A',
    engineerId: null, engineerName: 'Manoj Verma',
    branch: 'CNPL-001', createdBy: 'Admin User', priority: 'Medium',
    status: 'Completed',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }],
    wireRequired: false, wires: [],
    notes: 'Completed without issues.',
    createdAt: '2026-11-18',
    timeline: [
      { status: 'Scheduled', date: '2026-11-18', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-11-19', by: 'Admin',  note: '' },
      { status: 'Completed', date: '2026-11-20', by: 'Manoj Verma', note: 'Installation completed' },
    ],
  },
  {
    id: 'INS-019', leadId: null,
    customerName: 'Tanveer Shaikh', customerPhone: '9200200003', mobile: '9200200003',
    address: '8, Gulmohar Road', area: 'Juhu', locality: 'Juhu', city: 'Mumbai', pincode: '400049',
    plan: 'FTTH 100Mbps Monthly',
    slotDate: '2026-11-15', slotTime: '11:00', slot: 'Morning',
    assignedTeam: 'Team A',
    engineerId: null, engineerName: 'Suresh Iyer',
    branch: 'CNPL-001', createdBy: 'Admin User', priority: 'High',
    status: 'Completed',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }, { name: 'Router', qty: 1 }],
    wireRequired: true, wires: ['30m Drop Wire'],
    notes: 'Installation at high-rise — cable run via duct.',
    createdAt: '2026-11-12',
    timeline: [
      { status: 'Scheduled', date: '2026-11-12', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-11-13', by: 'Admin',  note: '' },
      { status: 'Completed', date: '2026-11-15', by: 'Suresh Iyer', note: 'Installation completed' },
    ],
  },
  {
    id: 'INS-020', leadId: null,
    customerName: 'Uma Krishnaswamy', customerPhone: '9200200004', mobile: '9200200004',
    address: '3, Colaba Causeway', area: 'Colaba', locality: 'Colaba', city: 'Mumbai', pincode: '400005',
    plan: 'P2P 1Gbps Annual',
    slotDate: '2026-12-02', slotTime: '09:00', slot: 'Morning',
    assignedTeam: 'Team B',
    engineerId: null, engineerName: 'Prakash Yadav',
    branch: 'CNPL-003', createdBy: 'Admin User', priority: 'High',
    status: 'Completed',
    hardwareRequired: true,
    hardware: [{ name: 'OLT SFP Module', qty: 1 }, { name: 'Router', qty: 1 }],
    wireRequired: false, wires: [],
    notes: 'P2P enterprise link — completed on first visit.',
    createdAt: '2026-11-30',
    timeline: [
      { status: 'Scheduled', date: '2026-11-30', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-12-01', by: 'Admin',  note: '' },
      { status: 'Completed', date: '2026-12-02', by: 'Prakash Yadav', note: 'Installation completed' },
    ],
  },
  {
    id: 'INS-021', leadId: null,
    customerName: 'Vasant Kulkarni', customerPhone: '9200200005', mobile: '9200200005',
    address: '21, Boat Club Road', area: 'Nariman Point', locality: 'Nariman Point', city: 'Mumbai', pincode: '400021',
    plan: 'FTTH 100Mbps Monthly',
    slotDate: '2026-12-02', slotTime: '14:00', slot: 'Afternoon',
    assignedTeam: 'Team B',
    engineerId: null, engineerName: 'Vikram Singh',
    branch: 'CNPL-003', createdBy: 'Admin User', priority: 'Medium',
    status: 'Completed',
    hardwareRequired: true,
    hardware: [{ name: 'ONT Device', qty: 1 }],
    wireRequired: false, wires: [],
    notes: 'Completed afternoon slot.',
    createdAt: '2026-11-30',
    timeline: [
      { status: 'Scheduled', date: '2026-11-30', by: 'System', note: '' },
      { status: 'Assigned',  date: '2026-12-01', by: 'Admin',  note: '' },
      { status: 'Completed', date: '2026-12-02', by: 'Vikram Singh', note: 'Installation completed' },
    ],
  },
]

let _installations = [...INIT_INSTALLATIONS]
const _listeners = []

function notify() { _listeners.forEach(fn => fn([..._installations])) }

export function getInstallations() { return [..._installations] }

export function getAllowedInstallationActions(installation) {
  const s = installation?.status ?? ''
  const hasteam = !!installation?.assignedTeam
  return {
    canComplete:         hasteam && ['Dispatched', 'In Progress'].includes(s),
    canCancel:           !['Completed', 'Cancelled'].includes(s),
    canReschedule:       !['Completed', 'Cancelled'].includes(s),
    canAssignTeam:       ['Scheduled', 'Assigned', 'Rescheduled'].includes(s),
    canMoveToHwCollection: s === 'Assigned',
    canDispatch:         s === 'Hardware Collection Pending',
    canMarkInProgress:   s === 'Dispatched',
    isFinal:             ['Completed', 'Cancelled'].includes(s),
  }
}

export function saveInstallation(inst) {
  const exists = _installations.find(i => i.id === inst.id)
  if (exists) {
    _installations = _installations.map(i => i.id === inst.id ? inst : i)
  } else {
    _installations = [inst, ..._installations]
  }
  notify()
}

// Business rule gate: before marking an installation linked to a lead as
// Completed, the lead's eKYC must be Completed. Returns
// { ekycBlocked: true, reason: '...' } if the gate rejects the action
// (installation status is NOT changed); returns the created customer object
// (or null) on success, matching the old return type for non-blocked calls.
// Callers must check result?.ekycBlocked to surface the blocking reason.
export function updateInstallationStatus(id, status, extra = {}) {
  const now = new Date().toISOString().split('T')[0]
  const { _by, _note, ...cleanExtra } = extra

  // eKYC gate: enforce that ekycStatus === 'Completed' on the linked lead
  // before allowing Installation Done for B2C/Resident leads.
  // Enterprise (Corporate) leads use a different KYC path and are exempt.
  if (status === 'Completed') {
    const inst = _installations.find(i => i.id === id)
    const actions = getAllowedInstallationActions(inst)
    if (!actions.canComplete) {
      return { blocked: true, reason: inst?.assignedTeam ? 'Installation must be Dispatched or In Progress before marking as Completed.' : 'A team must be assigned before marking the installation as Completed.' }
    }
    if (inst?.leadId) {
      const lead = getLeads().find(l => l.id === inst.leadId)
      if (lead && lead.pipeline !== 'Enterprise' && lead.ekycStatus !== 'Completed') {
        return { ekycBlocked: true, reason: 'eKYC must be completed for this lead before marking the installation as done.' }
      }
    }
  }

  const prevInst = _installations.find(i => i.id === id)
  let createdCustomer = null

  _installations = _installations.map(inst => {
    if (inst.id !== id) return inst
    const entry = { status, date: now, by: _by || 'Admin', note: _note || '' }
    const patch = { ...cleanExtra }
    if (status === 'Completed' && inst.leadId) {
      createdCustomer = convertLeadToCustomer(inst.leadId, _by)
      if (createdCustomer) patch.customerId = createdCustomer.id
    }
    return { ...inst, status, ...patch, timeline: [...(inst.timeline || []), entry] }
  })
  notify()

  if (prevInst) {
    if (createdCustomer) {
      logAudit({ module: 'Installations', action: 'Edit', details: `Installation ${id} completed — Customer ${createdCustomer.id} created for ${prevInst.customerName}`, customerId: createdCustomer.id })
    } else {
      logAudit({ module: 'Installations', action: 'Edit', details: `Installation ${id} status: ${prevInst.status} → ${status}` })
    }
  }

  return createdCustomer
}

// Lead -> Won and Lead -> Customer only ever happen this way — the moment
// an installation linked to a lead is marked Completed (whether from the
// Installation List's bulk action or Installation Detail's status action;
// both funnel through this same function). Guarded by
// lead.convertedToCustomerId so re-toggling an installation's status
// Completed -> something else -> Completed again never creates a second
// customer record for the same lead.
function convertLeadToCustomer(leadId, by) {
  const lead = getLeads().find(l => l.id === leadId)
  if (!lead || lead.convertedToCustomerId) return null

  const inst = _installations.find(i => i.leadId === leadId)
  const feasibility = getFeasibilityRequests().find(f => f.leadId === leadId)

  // Block conversion if feasibility was explicitly Rejected for B2C leads.
  if (lead.pipeline !== 'Enterprise' && feasibility?.feasibilityStatus === 'Rejected') return null

  const isCorporate = lead.pipeline === 'Enterprise'
  const typeId = isCorporate ? 'corporate' : 'resident'

  // Resolve connection.type: feasibility record (written when lead moves to
  // Feasibility stage) wins; then the installation record's connectionType;
  // then the lead's own siteType.
  const connectionType = feasibility?.connectionType || inst?.connectionType || lead.siteType || ''

  const customer = buildCustomerFromLead(lead)
  const customerWithConn = {
    ...customer,
    connection: { ...customer.connection, type: connectionType },
  }

  const customerLike = { name: customerWithConn.name, id: customerWithConn.id }
  const pppoeUsername = getPPPoEId(customerLike, typeId)
  const pppoePassword = applyPattern('{customerid}#Pass', buildCredentialTokens(customerLike))
  const appPassword   = getAppPassword(customerLike, typeId)

  const finalCustomer = {
    ...customerWithConn,
    pppoeUsername,
    radius: {
      ...(customerWithConn.radius ?? {}),
      pppoeUsername,
      pppoePassword,
      appPassword,
    },
  }

  addCustomer(finalCustomer)
  logAudit({ module: 'Customers', action: 'Create', details: `Customer ${finalCustomer.id} created from lead ${lead.id} (${lead.name}) via installation completion`, customerId: finalCustomer.id })
  const now = new Date().toISOString().split('T')[0]
  saveLead({
    ...lead,
    stage: 'Won',
    daysInStage: 0,
    lastActivity: 'Installation completed — converted to customer',
    convertedToCustomerId: finalCustomer.id,
    stageHistory: [...(lead.stageHistory ?? []), { stage: 'Won', date: now, movedBy: by || 'Admin', fields: {} }],
  })
  return finalCustomer
}

export function subscribeInstallations(fn) {
  _listeners.push(fn)
  return () => { const i = _listeners.indexOf(fn); if (i >= 0) _listeners.splice(i, 1) }
}

export function nextInstallationId() {
  const nums = _installations
    .map(i => i.id.match(/^INS-(\d+)$/))
    .filter(Boolean)
    .map(m => Number(m[1]))
  const next = (nums.length ? Math.max(...nums) : 0) + 1
  return `INS-${String(next).padStart(3, '0')}`
}
