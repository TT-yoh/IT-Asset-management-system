import React, { useId, useState } from 'react';
import { Building2, ClipboardList, UserPlus } from 'lucide-react';
import { Asset, Branch, Department, User } from '../../types';
import {
  AssetSpecs,
  AssetSpecValue,
  OWNERSHIP_LABELS,
  SpecFieldDef,
  formatSpecValue,
  specFieldsForCategory
} from '../../../shared/asset-fields';

const INPUT_CLASS =
  'w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-emerald-500 transition';
const LABEL_CLASS = 'block text-slate-300 font-semibold mb-1';
const SECTION_CLASS = 'bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 space-y-3';
const SECTION_TITLE_CLASS = 'flex items-center gap-2 text-slate-300 font-semibold text-xs border-b border-slate-800/60 pb-2';

/** A person added from the asset form. They are staff (no system login) until an admin gives them access. */
export interface NewPersonData {
  fullName: string;
  email: string;
  branchId: string;
  branchName: string;
  departmentId?: string;
  departmentName?: string;
}

type UsageFields = Pick<Asset, 'assignedToUserId' | 'assignedToUserName' | 'usageType' | 'departmentId' | 'departmentName'>;

/**
 * How a device that is not with one person is used. Records saved before the usage
 * field existed count as shared when they have a department, otherwise as in storage.
 */
export function effectiveUsage(asset: Partial<UsageFields>): 'SHARED' | 'STORAGE' {
  if (asset.usageType) return asset.usageType;
  return asset.departmentId || asset.departmentName ? 'SHARED' : 'STORAGE';
}

/**
 * Who uses an asset that is not with one person: "Shared · Finance", "Shared · Whole branch"
 * or "In storage". Null when it is with a person.
 */
export function describeUnassignedPlace(asset: UsageFields): string | null {
  if (asset.assignedToUserId || asset.assignedToUserName) return null;
  if (effectiveUsage(asset) === 'SHARED') {
    return `Shared · ${asset.departmentName?.trim() || 'Whole branch'}`;
  }
  return 'In storage';
}

/** Values of the special "Assigned to" options. */
const ADD_PERSON_VALUE = '__add_person__';
const SHARED_VALUE = '__shared__';
const STORAGE_VALUE = '__storage__';

const AddPersonForm: React.FC<{
  branches: Branch[];
  departments: Department[];
  defaultBranchId?: string;
  onAdd: (data: NewPersonData) => Promise<{ success: boolean; user?: User; error?: string }>;
  onAdded: (user: User) => void;
  onCancel: () => void;
}> = ({ branches, departments, defaultBranchId, onAdd, onAdded, onCancel }) => {
  const nameId = useId();
  const emailId = useId();
  const branchId = useId();
  const deptId = useId();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [branch, setBranch] = useState(
    (defaultBranchId && branches.some(b => b.id === defaultBranchId) ? defaultBranchId : branches[0]?.id) || ''
  );
  const [department, setDepartment] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (saving) return;
    const name = fullName.trim();
    if (!name) { setError('Enter the person\'s full name.'); return; }
    const b = branches.find(x => x.id === branch);
    if (!b) { setError('Pick the branch this person works at.'); return; }
    const d = departments.find(x => x.id === department);
    setSaving(true);
    setError(null);
    try {
      const res = await onAdd({
        fullName: name,
        email: email.trim().toLowerCase(),
        branchId: b.id,
        branchName: b.name,
        departmentId: d?.id,
        departmentName: d?.name
      });
      if (res.success && res.user) onAdded(res.user);
      else setError(res.error || 'Could not add this person.');
    } catch (err: any) {
      setError(err?.message || 'Could not add this person.');
    } finally {
      setSaving(false);
    }
  };

  // This sits inside the asset form: Enter adds the person instead of saving the asset.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); void submit(); }
  };

  return (
    <div className="mt-2 p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2">
      <div className="flex items-center gap-1.5 text-emerald-300 font-semibold text-xs">
        <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Add a new person</span>
      </div>
      <div>
        <label htmlFor={nameId} className={LABEL_CLASS}>Full name *</label>
        <input id={nameId} type="text" maxLength={120} autoFocus value={fullName}
          onChange={(e) => setFullName(e.target.value)} onKeyDown={onKeyDown} className={INPUT_CLASS} />
      </div>
      <div>
        <label htmlFor={emailId} className={LABEL_CLASS}>
          Email <span className="text-slate-500 font-normal">(optional)</span>
        </label>
        <input id={emailId} type="email" maxLength={200} value={email}
          onChange={(e) => setEmail(e.target.value)} onKeyDown={onKeyDown} className={INPUT_CLASS} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label htmlFor={branchId} className={LABEL_CLASS}>Branch *</label>
          <select id={branchId} value={branch} onChange={(e) => setBranch(e.target.value)} className={`${INPUT_CLASS} cursor-pointer`}>
            {branches.length === 0 && <option value="">No branches yet</option>}
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={deptId} className={LABEL_CLASS}>Department</label>
          <select id={deptId} value={department} onChange={(e) => setDepartment(e.target.value)} className={`${INPUT_CLASS} cursor-pointer`}>
            <option value="">No department</option>
            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
      </div>
      <p className="text-[10px] text-slate-400">
        They are added to Users as staff without a login. You can give them system access there later.
      </p>
      {error && <p role="alert" className="text-[11px] text-red-400">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={saving}
          className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 transition disabled:opacity-50">
          Cancel
        </button>
        <button type="button" onClick={() => void submit()} disabled={saving}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition disabled:opacity-50">
          {saving ? 'Adding…' : 'Add & assign'}
        </button>
      </div>
    </div>
  );
};

interface AssetExtendedFieldsProps {
  formData: Partial<Asset>;
  departments: Department[];
  onChange: (patch: Partial<Asset>) => void;
  /** "Assigned to" picker. Omitted for people who cannot assign equipment. */
  assignment?: {
    users: User[];
    selectedUserId: string;
    onChange: (userId: string) => void;
    /** Set when the asset is already checked out: shown as text, changed via the Checkouts page. */
    lockedToName?: string | null;
    /** Lets the person filling in the form add someone who is not on the list yet. */
    addPerson?: {
      branches: Branch[];
      defaultBranchId?: string;
      /** Creates the person; on success the form selects them. */
      onAdd: (data: NewPersonData) => Promise<{ success: boolean; user?: User; error?: string }>;
    };
  };
  /** Set while the asset is with a person: its department is theirs and is shown read-only. */
  departmentFromUser?: { userName: string; departmentName: string } | null;
}

const SpecField: React.FC<{
  def: SpecFieldDef;
  value: AssetSpecValue | undefined;
  onChange: (value: AssetSpecValue | undefined) => void;
}> = ({ def, value, onChange }) => {
  const id = useId();

  if (def.type === 'boolean') {
    return (
      <div className="flex items-center gap-2 sm:pt-6">
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked)}
          className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
        />
        <label htmlFor={id} className="text-slate-300 font-semibold cursor-pointer">{def.label}</label>
      </div>
    );
  }

  if (def.type === 'select') {
    return (
      <div>
        <label htmlFor={id} className={LABEL_CLASS}>{def.label}</label>
        <select
          id={id}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || undefined)}
          className={`${INPUT_CLASS} cursor-pointer`}
        >
          <option value="">Not specified</option>
          {def.options?.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>
        {def.label}
        {def.unit && <span className="text-slate-500 font-normal"> ({def.unit})</span>}
      </label>
      <input
        id={id}
        type={def.type === 'number' ? 'number' : def.type === 'date' ? 'date' : 'text'}
        min={def.type === 'number' ? 0 : undefined}
        step={def.type === 'number' ? 'any' : undefined}
        maxLength={def.type === 'text' ? 200 : undefined}
        value={value === undefined || typeof value === 'boolean' ? '' : String(value)}
        placeholder={def.placeholder}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '') return onChange(undefined);
          onChange(def.type === 'number' ? Number(raw) : raw);
        }}
        className={`${INPUT_CLASS} ${def.type === 'text' ? '' : 'font-mono'}`}
      />
    </div>
  );
};

/**
 * Form sections for the fields added on top of the core asset record:
 * location and department (every device) and the device-specific details that
 * depend on the selected category.
 */
export const AssetExtendedFields: React.FC<AssetExtendedFieldsProps> = ({ formData, departments, onChange, assignment, departmentFromUser }) => {
  const assigneeId = useId();
  const departmentId = useId();
  const [addingPerson, setAddingPerson] = useState(false);
  const usage = effectiveUsage(formData);
  // A spare serves no department; a device that becomes shared starts at "The whole branch"
  // (any department left over from a previous holder is not who uses it now).
  const setUsage = (next: 'SHARED' | 'STORAGE') => {
    if (next === usage) return;
    onChange({ usageType: next, departmentId: '', departmentName: '' });
  };
  const specFields = specFieldsForCategory(formData.categoryId, formData.categoryName);
  const specs: AssetSpecs = formData.specs || {};

  const setSpec = (key: string, value: AssetSpecValue | undefined) => {
    const next: AssetSpecs = { ...specs };
    if (value === undefined) delete next[key];
    else next[key] = value;
    onChange({ specs: next });
  };

  return (
    <>
      <div className={SECTION_CLASS}>
        <div className={SECTION_TITLE_CLASS}>
          <Building2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <span>Assignment &amp; Department</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* "Assigned to" takes the place of the old free-text "Location within Branch":
              a device is either with one of the system's users or kept at its branch. */}
          {assignment && (
            <div>
              <label htmlFor={assigneeId} className={LABEL_CLASS}>Assigned to</label>
              {assignment.lockedToName ? (
                <div className={`${INPUT_CLASS} text-slate-300 text-xs`}>
                  {assignment.lockedToName}. To give it to someone else, return it on the Checkouts page first.
                </div>
              ) : (
                <>
                  <select
                    id={assigneeId}
                    value={addingPerson
                      ? ADD_PERSON_VALUE
                      : assignment.selectedUserId || (usage === 'SHARED' ? SHARED_VALUE : STORAGE_VALUE)}
                    onChange={(e) => {
                      const value = e.target.value;
                      if (value === ADD_PERSON_VALUE) { setAddingPerson(true); return; }
                      setAddingPerson(false);
                      if (value === SHARED_VALUE || value === STORAGE_VALUE) {
                        assignment.onChange('');
                        setUsage(value === SHARED_VALUE ? 'SHARED' : 'STORAGE');
                        return;
                      }
                      assignment.onChange(value);
                    }}
                    className={`${INPUT_CLASS} cursor-pointer`}
                  >
                    <option value={SHARED_VALUE}>Shared – a department or the whole branch</option>
                    <option value={STORAGE_VALUE}>Nobody – in storage (spare)</option>
                    {assignment.users.map((u) => (
                      <option key={u.id} value={u.id} disabled={u.status === 'SUSPENDED'}>
                        {u.fullName}{u.branchName ? ` (${u.branchName})` : ''}
                        {u.status === 'INVITED' ? ' – invited' : u.status === 'SUSPENDED' ? ' – suspended' : ''}
                      </option>
                    ))}
                    {assignment.addPerson && (
                      <option value={ADD_PERSON_VALUE}>+ Add a new person…</option>
                    )}
                  </select>
                  {addingPerson && assignment.addPerson ? (
                    <AddPersonForm
                      branches={assignment.addPerson.branches}
                      departments={departments}
                      defaultBranchId={assignment.addPerson.defaultBranchId}
                      onAdd={assignment.addPerson.onAdd}
                      onAdded={(user) => { setAddingPerson(false); assignment.onChange(user.id); }}
                      onCancel={() => setAddingPerson(false)}
                    />
                  ) : (
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {assignment.selectedUserId
                        ? 'It will be checked out to this person when you save.'
                        : usage === 'SHARED'
                          ? 'Used by many people. Choose who uses it on the right.'
                          : assignment.addPerson
                            ? 'A spare. Or pick a person, choose "+ Add a new person…", or Shared.'
                            : assignment.users.length === 0
                              ? 'No staff yet. Add people under Users to assign devices to them.'
                              : 'A spare. Or pick one of your users, or Shared.'}
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {departmentFromUser ? (
            <div>
              <label htmlFor={departmentId} className={LABEL_CLASS}>Owning Department</label>
              {/* Read-only while the asset is with a person: their department is the asset's. */}
              <div id={departmentId} className={`${INPUT_CLASS} text-slate-200`}>
                {departmentFromUser.departmentName || 'No department'}
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {departmentFromUser.departmentName
                  ? `Taken from ${departmentFromUser.userName}.`
                  : `${departmentFromUser.userName} has no department. Set one for them under Users.`}
              </p>
            </div>
          ) : usage === 'SHARED' ? (
            // Shared (a printer, a switch, a reception PC): one department, or everyone at the branch.
            <div>
              <label htmlFor={departmentId} className={LABEL_CLASS}>
                Who uses it <span className="text-rose-400">*</span>
              </label>
              <select
                id={departmentId}
                value={formData.departmentId || ''}
                onChange={(e) => {
                  const d = departments.find(x => x.id === e.target.value);
                  onChange({ usageType: 'SHARED', departmentId: d?.id || '', departmentName: d?.name || '' });
                }}
                className={`${INPUT_CLASS} cursor-pointer`}
              >
                <option value="">The whole branch</option>
                {departments.length > 0 && (
                  <optgroup label="One department">
                    {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </optgroup>
                )}
              </select>
              <p className="text-[10px] text-slate-400 mt-0.5">Pick the department that uses it, or the whole branch if everyone there does.</p>
            </div>
          ) : !assignment ? (
            // No "Assigned to" picker for this user: still let them say shared or spare.
            <div>
              <label htmlFor={departmentId} className={LABEL_CLASS}>How it is used</label>
              <select
                id={departmentId}
                value={usage}
                onChange={(e) => setUsage(e.target.value === 'SHARED' ? 'SHARED' : 'STORAGE')}
                className={`${INPUT_CLASS} cursor-pointer`}
              >
                <option value="SHARED">Shared – a department or the whole branch</option>
                <option value="STORAGE">In storage (spare)</option>
              </select>
            </div>
          ) : null}
        </div>
      </div>

      {specFields.length > 0 && (
        <div className={SECTION_CLASS}>
          <div className={SECTION_TITLE_CLASS}>
            <ClipboardList className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>Device Details for {formData.categoryName || 'this category'}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {specFields.map((def) => (
              <SpecField key={def.key} def={def} value={specs[def.key]} onChange={(value) => setSpec(def.key, value)} />
            ))}
          </div>
        </div>
      )}
    </>
  );
};

/** Read-only list of the extended fields that have a value, for the asset detail view. */
export const AssetExtendedDetails: React.FC<{ asset: Asset }> = ({ asset }) => {
  const specFields = specFieldsForCategory(asset.categoryId, asset.categoryName);
  const specs: AssetSpecs = asset.specs || {};

  const rows: Array<[string, string]> = [];
  const add = (label: string, value?: string | null) => {
    if (value && String(value).trim()) rows.push([label, String(value).trim()]);
  };

  add('Manufacturer', asset.manufacturer);
  add('Supplier', asset.supplier);
  add('Invoice / PO', asset.invoiceNumber);
  if (!asset.assignedToUserId && !asset.assignedToUserName) {
    add('Used by', effectiveUsage(asset) === 'SHARED'
      ? `Shared – ${asset.departmentName || 'the whole branch'}`
      : 'Nobody – in storage (spare)');
  }
  add('Department', asset.departmentName);
  if (asset.ownershipType && asset.ownershipType !== 'OWNED') {
    add('Ownership', OWNERSHIP_LABELS[asset.ownershipType]);
    add('Lease ends', asset.leaseEndDate);
  }
  for (const def of specFields) {
    add(def.label, formatSpecValue(def, specs[def.key]));
  }

  if (rows.length === 0) return null;

  return (
    <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-2xl">
      <h3 className="text-slate-500 text-[10px] uppercase font-bold mb-2">Sourcing, Ownership &amp; Device Details</h3>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 border-b border-slate-800/60 pb-1.5">
            <dt className="text-slate-400">{label}</dt>
            <dd className="text-slate-100 font-medium text-right break-words min-w-0">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
};
