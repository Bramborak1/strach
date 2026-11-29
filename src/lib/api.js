import { supabase } from '../supabaseClient'

export async function loadRecords(userName) {
  let q = supabase
    .from('earnings')
    .select('*')
    .eq('deleted', false)
    .order('created_at', { ascending: false })
  if (userName) q = q.eq('user_name', userName)
  const { data, error } = await q
  if (error) throw error
  return data
}

export async function loadUsers() {
  // select('*'), aby aplikace fungovala i před přidáním sloupce "active"
  const { data, error } = await supabase.from('users').select('*').order('name')
  if (error) throw error
  return data.map((u) => ({ id: u.id, name: u.name, active: u.active !== false }))
}
