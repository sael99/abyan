import { rooms, type Account } from './model.ts';

type DemoAccount = Account & { password: string };

const existingAccounts: DemoAccount[] = [
  { id: 'admin', name: 'مدير النظام', room: 'joint', role: 'admin', password: 'Demo-Admin-94' },
  { id: 'officer', name: 'موظف إدارة أمن أبين', room: 'north', role: 'officer', password: 'Demo-Report-41' },
  { id: 'supervisor', name: 'مشرف إدارة أمن أبين', room: 'north', role: 'supervisor', password: 'Demo-Supervise-57' },
  { id: 'coordinator', name: 'منسق الغرفة المشتركة', room: 'joint', role: 'coordinator', password: 'Demo-Coordinate-63' },
  { id: 'other', name: 'موظف الشرطة', room: 'south', role: 'officer', password: 'Demo-SecondRoom-28' },
  { id: 'reviewer', name: 'مراجع التصاريح', room: 'north', role: 'reviewer', password: 'Demo-Review-72' },
  { id: 'approver', name: 'معتمد التصاريح', room: 'north', role: 'approver', password: 'Demo-Approve-86' },
  { id: 'police-supervisor', name: 'مشرف الشرطة', room: 'south', role: 'supervisor', password: 'Demo-Police-Supervisor' },
];

const additionalAgencies = [
  { room: 'state-security', prefix: 'state', passwordPart: 'State' },
  { room: 'national-security', prefix: 'national', passwordPart: 'National' },
  { room: 'special-security', prefix: 'special', passwordPart: 'Special' },
  { room: 'rescue-police', prefix: 'rescue', passwordPart: 'Rescue' },
  { room: 'abyan-axis', prefix: 'axis', passwordPart: 'Axis' },
];

export const demoAccounts: DemoAccount[] = [
  ...existingAccounts,
  ...additionalAgencies.flatMap(({ room, prefix, passwordPart }): DemoAccount[] => [
    { id: prefix + '-officer', name: 'موظف ' + rooms[room], room, role: 'officer', password: 'Demo-' + passwordPart + '-Officer' },
    { id: prefix + '-supervisor', name: 'مشرف ' + rooms[room], room, role: 'supervisor', password: 'Demo-' + passwordPart + '-Supervisor' },
  ]),
];
