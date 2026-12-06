import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Client } from './client';
import { roles, rooms, scopeLabels, type Account, type Unit } from './model';
import { Form, Pending, useResource, value } from './ui';

export function AccountAdmin({ api }: { api: Client }) {
  const users = useResource(() => api<Account[]>('/admin/users'), [api]);
  const organization = useResource(() => api<Unit[]>('/organization'), [api]);
  const units = organization.result ?? [];
  const labels = scopeLabels(units);
  const [agency, setAgency] = useState('north');
  const [kind, setKind] = useState<Unit['kind']>('department');
  const [addingUnit, setAddingUnit] = useState(false);
  const agencyOf = (id: string) => {
    const unit = units.find(item => item.id === id);
    return units.find(item => item.id === unit?.parent)?.parent ?? unit?.parent ?? id;
  };
  const [editor, setEditor] = useState<Account | 'new'>();
  const [message, setMessage] = useState('');
  const current = editor === 'new' ? undefined : editor;
  return <>
    <div className="page-heading"><div><h1>إدارة المستخدمين</h1><p>حدد الجهة والوحدة والدور لكل حساب.</p></div>
      <button disabled={!organization.result} onClick={() => { setMessage(''); setAgency('north'); setEditor('new'); }}><Plus size={18} /> إضافة مستخدم</button>
    </div>
    {message && <p role="status" className="pill green">{message}</p>}
    <section className="panel padded">
      <h2>الجهات والأقسام والألوية والوحدات</h2>
      <button className="ghost" onClick={() => setAddingUnit(!addingUnit)}>{addingUnit ? 'إلغاء الإضافة' : 'إضافة قسم أو لواء أو وحدة'}</button>
      {addingUnit && <Form label="حفظ" submit={async data => {
        await api('/admin/units', 'POST', { name: value(data, 'name'), parent: value(data, 'parent'), kind });
        setAddingUnit(false);
        setMessage('تمت إضافة الوحدة التنظيمية');
        organization.refresh();
      }}>
        <label>النوع<select value={kind} onChange={event => setKind(event.target.value as Unit['kind'])}>
          <option value="department">قسم</option><option value="brigade">لواء</option><option value="unit">وحدة</option>
        </select></label>
        <label>الجهة أو اللواء<select name="parent" key={kind} required>
          {(kind === 'department' ? Object.keys(rooms).filter(id => id !== 'joint')
            : ['abyan-axis', ...(kind === 'unit' ? units.filter(unit => unit.kind === 'brigade').map(unit => unit.id) : [])])
            .map(id => <option key={id} value={id}>{labels[id]}</option>)}
        </select></label>
        <label>الاسم<input name="name" maxLength={100} required /></label>
      </Form>}
      {organization.result ? <ul>{units.map(unit => <li key={unit.id}>{labels[unit.id]}</li>)}</ul>
        : <Pending error={organization.error} retry={organization.refresh} />}
    </section>
    {editor && <section className="panel padded">
      <div className="section-heading compact"><h2>{current ? 'تعديل الحساب' : 'مستخدم جديد'}</h2>
        <button className="ghost" onClick={() => setEditor(undefined)}>إلغاء</button></div>
      <Form key={current?.id ?? 'new'} label="حفظ الحساب" submit={async data => {
        const details = { name: value(data, 'name'), agency, room: value(data, 'room'), role: value(data, 'role') };
        if (current) await api('/admin/users/' + current.id, 'PATCH', details);
        else await api('/admin/users', 'POST', { ...details, username: value(data, 'username'), password: value(data, 'password') });
        setEditor(undefined);
        setMessage(current ? 'تم تحديث الحساب' : 'تم إنشاء الحساب');
        users.refresh();
      }}>
        {current ? <p className="reference">{current.id}</p> : <>
          <label>اسم المستخدم<input name="username" dir="ltr" autoComplete="off" minLength={3} maxLength={40} required /></label>
          <label>كلمة المرور<input name="password" type="password" dir="ltr" autoComplete="new-password" minLength={10} maxLength={128} required /></label>
        </>}
        <label>الاسم المعروض<input name="name" defaultValue={current?.name} maxLength={100} required /></label>
        <label>الجهة<select value={agency} onChange={event => setAgency(event.target.value)}>
          {Object.entries(rooms).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>الوحدة التنظيمية<select name="room" key={agency} defaultValue={current && agencyOf(current.room) === agency ? current.room : agency}>
          <option value={agency}>مقر الجهة</option>
          {units.filter(unit => agencyOf(unit.id) === agency).map(unit => <option key={unit.id} value={unit.id}>{labels[unit.id]}</option>)}
        </select></label>
        <label>الدور<select name="role" defaultValue={current?.role}>{Object.entries(roles).filter(([id]) => id !== 'admin').map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      </Form>
    </section>}
    <section className="panel">
      <div className="section-heading"><h2>حسابات المستخدمين</h2></div>
      {users.result ? <div className="table-scroll"><table>
        <thead><tr><th>المستخدم</th><th>الجهة والوحدة</th><th>الدور</th><th>الإجراء</th></tr></thead>
        <tbody>{users.result.map(user => <tr key={user.id}><td>{user.name}<small className="reference">{user.id}</small></td>
          <td>{user.role === 'admin' ? 'إدارة النظام' : labels[user.room]}</td><td>{roles[user.role]}</td>
          <td>{user.role !== 'admin' && <button className="ghost" disabled={!organization.result} onClick={() => { setMessage(''); setAgency(agencyOf(user.room)); setEditor(user); }}>تعديل</button>}</td></tr>)}</tbody>
      </table></div> : <Pending error={users.error} retry={users.refresh} />}
    </section>
  </>;
}



