const additionalOffices = {
  public_works: 'مكتب الأشغال العامة والطرق',
  agriculture: 'مكتب الزراعة والري',
  security: 'إدارة أمن وشرطة محافظة أبين',
  dir_zingibar: 'إدارة السلطة المحلية بمديرية زنجبار',
  dir_khanfar: 'إدارة السلطة المحلية بمديرية خنفر',
  dir_lawdar: 'إدارة السلطة المحلية بمديرية لودر',
  dir_rassad: 'إدارة السلطة المحلية بمديرية رصد (يافع)',
  dir_mudiyah: 'إدارة السلطة المحلية بمديرية مودية',
  dir_ahwar: 'إدارة السلطة المحلية بمديرية أحور',
  dir_alwadi: 'إدارة السلطة المحلية بمديرية الوضيع',
  dir_mafhad: 'إدارة السلطة المحلية بمديرية المحفد',
  dir_sarar: 'إدارة السلطة المحلية بمديرية سرار (يافع)',
  dir_sibah: 'إدارة السلطة المحلية بمديرية سباح (يافع)',
  dir_jayshan: 'إدارة السلطة المحلية بمديرية جيشان',
} as const;

export const additionalDemoManagers = Object.entries(additionalOffices).map(([id, office]) => ({
  officeId: id as keyof typeof additionalOffices,
  office,
  username: `${id}.manager`,
  email: `${id}.manager@abyan.example`,
  displayName: 'مدير الجهة',
  role: 'manager' as const,
}));
