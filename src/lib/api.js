import { supabase } from '../supabaseClient'

const KEY = 'strasaci_token'
export const getToken = () => localStorage.getItem(KEY)
export const clearToken = () => localStorage.removeItem(KEY)

const MESSAGES = {
  BAD_LOGIN: 'Špatné jméno nebo PIN.',
  LOCKED: 'Moc pokusů. Zkus to znovu za 10 minut.',
  INACTIVE: 'Účet není aktivní. Ozvi se Milanovi.',
  BAD_PIN: 'Současný PIN není správný.',
  WEAK_PIN: 'PIN musí mít aspoň 4 číslice.',
  WEB_DUPLICATE: 'Tento účet z webu už má jiný brigádník.',
  DUPLICATE: 'Brigádník s tímto jménem už existuje.',
  MONTH_CLOSED: 'Měsíc je uzavřený, záznam nejde změnit.',
  FORBIDDEN: 'Na tohle nemáš oprávnění.',
  INVALID_HOURS: 'Zadej počet hodin.',
  INVALID_AMOUNT: 'Zadej částku.',
  INVALID_NOTE: 'Napiš, za co hotovost je.',
  INVALID_TYPE: 'Tento typ záznamu už není aktivní.',
  INVALID: 'Vyplň všechny údaje.',
  NOT_FOUND: 'Záznam nebyl nalezen.',
  NOT_AUTHENTICATED: 'Přihlášení vypršelo, přihlas se znovu.',
}

export class ApiError extends Error {}

let onUnauthorized = () => {}
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn }

export async function rpc(name, args = {}, { auth = true } = {}) {
  const params = auth ? { p_token: getToken(), ...args } : args
  const { data, error } = await supabase.rpc(name, params)
  if (error) {
    const code = Object.keys(MESSAGES).find((k) => error.message?.includes(k))
    if (code === 'NOT_AUTHENTICATED') { clearToken(); onUnauthorized() }
    console.error(name, error)
    throw new ApiError(MESSAGES[code] || 'Něco se pokazilo. Zkus to znovu.')
  }
  return data
}

export async function login(name, pin) {
  const res = await rpc('api_login', { p_name: name, p_pin: pin }, { auth: false })
  localStorage.setItem(KEY, res.token)
  return res.user
}

export async function logout() {
  const t = getToken()
  clearToken()
  if (t) await supabase.rpc('api_logout', { p_token: t })
}

export const loadRecords = (userName = null) => rpc('api_records', { p_user: userName })
export const loadUsers = () => rpc('api_users')
export const loadClosings = () => rpc('api_closings')
