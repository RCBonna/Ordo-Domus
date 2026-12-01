import { supabase } from '../lib/supabaseClient';

export interface UserProfile {
  nome: string;
  email: string;
  telefone: string;
}

export async function fetchMyProfile(userId: string, fallbackEmail?: string | null): Promise<UserProfile> {
  const { data, error } = await supabase
    .from('perfis')
    .select('nome,email,telefone')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) {
    return {
      nome: '',
      email: fallbackEmail || '',
      telefone: '',
    };
  }

  return {
    nome: data.nome?.trim() || '',
    email: data.email?.trim() || fallbackEmail || '',
    telefone: data.telefone?.trim() || '',
  };
}

export async function updateMyProfile(params: { nome: string; telefone: string }): Promise<{ nome: string; telefone: string }> {
  const cleanName = params.nome.trim();
  const cleanPhone = params.telefone.trim();

  if (!cleanName) {
    throw new Error('Informe seu nome.');
  }

  const { data, error } = await supabase.rpc('atualizar_meu_perfil', {
    p_nome: cleanName,
    p_telefone: cleanPhone || null,
  });

  if (error) {
    throw error;
  }

  const row = (data || {}) as { nome?: string; telefone?: string | null };
  return {
    nome: row.nome?.trim() || cleanName,
    telefone: row.telefone?.trim() || cleanPhone,
  };
}
