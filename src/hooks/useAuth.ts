import { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabaseClient';
import { logger } from '../lib/logger';
import { clearObservabilityUser, setObservabilityUser } from '../lib/observability';
import { fetchMyProfile } from '../repositories/profileRepository';
import type { UnitMembership } from '../types/domain';

export type Unidade = UnitMembership;

export function useAuth() {
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);
  const [currentUserName, setCurrentUserName] = useState<string | null>(null);
  const [currentUserPhone, setCurrentUserPhone] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isSystemAdmin, setIsSystemAdmin] = useState<boolean>(false);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [unidadeAtiva, setUnidadeAtivaState] = useState<Unidade | null>(() => {
    const saved = localStorage.getItem('ordo_domus_unidade_ativa');
    return saved ? JSON.parse(saved) : null;
  });

  const setUnidadeAtiva = (u: Unidade | null) => {
    setUnidadeAtivaState(u);
    if (u) localStorage.setItem('ordo_domus_unidade_ativa', JSON.stringify(u));
    else localStorage.removeItem('ordo_domus_unidade_ativa');
  };

  const reconciliarUnidadeAtiva = (lista: Unidade[]) => {
    setUnidadeAtivaState((atual) => {
      let proxima: Unidade | null = null;
      if (lista.length === 1) {
        proxima = lista[0];
      } else if (atual) {
        proxima = lista.find((u) => u.id === atual.id) || null;
      }

      if (proxima) {
        localStorage.setItem('ordo_domus_unidade_ativa', JSON.stringify(proxima));
      } else {
        localStorage.removeItem('ordo_domus_unidade_ativa');
      }

      if (
        atual &&
        proxima &&
        atual.id === proxima.id &&
        atual.nome === proxima.nome &&
        atual.papel === proxima.papel &&
        atual.status === proxima.status
      ) {
        return atual;
      }

      return proxima;
    });
  };
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [pendentesCount, setPendentesCount] = useState(0);
  const isLoggingOut = useRef(false);
  const loadedUserIdRef = useRef<string | null>(null);
  const inFlightUserIdRef = useRef<string | null>(null);

  const carregarUnidades = async (userId: string): Promise<Unidade[]> => {
    try {
      const { data: membros, error: erroMembros } = await supabase
        .from('membros_unidades')
        .select('unidade_id, papel, status')
        .eq('user_id', userId)
        .eq('status', 'aprovado');

      if (erroMembros || !membros || membros.length === 0) return [];

      const unidadeIds = membros.map(m => m.unidade_id);
      const { data: unidadesData, error: erroUnidades } = await supabase
        .from('unidades')
        .select('id, nome')
        .in('id', unidadeIds);

      if (erroUnidades || !unidadesData) return [];

      return membros.map(m => {
        const unidade = unidadesData.find(u => u.id === m.unidade_id);
        if (!unidade) return null;
        return { id: unidade.id, nome: unidade.nome, papel: m.papel, status: m.status };
      }).filter(Boolean) as Unidade[];
    } catch {
      logger.warn('Falha ao carregar unidades do usuario.');
      return [];
    }
  };

  const carregarContagemPendentes = async () => {
    if (!unidadeAtiva?.id || unidadeAtiva?.papel !== 'admin') {
      setPendentesCount(0);
      return;
    }
    try {
      const { data, error } = await supabase.rpc('listar_pendentes', { p_unidade_id: unidadeAtiva.id });
      if (!error && data) setPendentesCount(data.length);
      else if (error) logger.warn('RPC de pendentes indisponivel.');
    } catch {
      logger.warn('Falha ao carregar contagem de pendentes.');
    }
  };

  const handleLogout = async () => {
    isLoggingOut.current = true;
    loadedUserIdRef.current = null;
    inFlightUserIdRef.current = null;
    setCurrentUserEmail(null);
    setCurrentUserName(null);
    setCurrentUserPhone(null);
    setCurrentUserId(null);
    clearObservabilityUser();
    setIsSystemAdmin(false);
    setUnidades([]);
    setUnidadeAtiva(null);
    setIsAuthLoading(false);
    try {
      await supabase.auth.signOut({ scope: 'global' });
    } catch {
      logger.warn('Falha ao encerrar sessao.');
    }
    setTimeout(() => { isLoggingOut.current = false; }, 2000);
  };

  useEffect(() => {
    let cancelled = false;
    let fallbackTimer: NodeJS.Timeout;

    const processarSessao = async (userId: string, email: string | undefined) => {
      if (cancelled || isLoggingOut.current) return;
      if (inFlightUserIdRef.current === userId) return;

      const isSameLoadedUser = loadedUserIdRef.current === userId;
      inFlightUserIdRef.current = userId;
      
      setCurrentUserId(userId);
      setObservabilityUser(userId);
      setCurrentUserEmail(email || null);
      if (!isSameLoadedUser) {
        setIsAuthLoading(true);
      }

      // Reinicia o timer a cada tentativa para garantir que não ficaremos presos
      clearTimeout(fallbackTimer);
      fallbackTimer = setTimeout(() => {
        if (!cancelled && !isLoggingOut.current) {
          logger.warn('Processamento de sessao demorou; liberando tela.');
          setIsAuthLoading(false);
        }
      }, 5000);

      try {
        const [sysAdminResult, lista, profile] = await Promise.all([
          supabase.rpc('is_system_admin'),
          carregarUnidades(userId),
          fetchMyProfile(userId, email),
        ]);
        if (cancelled || isLoggingOut.current) return;
        setIsSystemAdmin(Boolean(sysAdminResult.data));
        setCurrentUserName(profile.nome || null);
        setCurrentUserPhone(profile.telefone || null);
        setUnidades(lista);
        reconciliarUnidadeAtiva(lista);
        loadedUserIdRef.current = userId;
      } catch {
        logger.warn('Falha ao processar sessao.');
      } finally {
        if (inFlightUserIdRef.current === userId) {
          inFlightUserIdRef.current = null;
        }
        if (!cancelled) {
          setIsAuthLoading(false);
          clearTimeout(fallbackTimer);
        }
      }
    };

    const inicializar = async () => {
      fallbackTimer = setTimeout(() => {
        if (!cancelled) {
          logger.warn('Inicializacao demorou; liberando tela.');
          setIsAuthLoading(false);
        }
      }, 5000);

      try {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error) throw error;
        
        logger.debug(session?.user ? 'Sessao inicial encontrada.' : 'Sessao inicial ausente.');
        
        if (session?.user) {
          await processarSessao(session.user.id, session.user.email);
        } else {
          setIsAuthLoading(false);
          clearTimeout(fallbackTimer);
        }
      } catch {
        logger.warn('Falha na inicializacao de autenticacao.');
        setIsAuthLoading(false);
        clearTimeout(fallbackTimer);
      }
    };

    inicializar();

    // IMPORTANTE: callback síncrono (sem await em chamadas supabase.*) para evitar deadlock
    // interno no GoTrueClient em inicialização, troca de aba ou refresh de token.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      logger.debug(`Evento de autenticacao: ${event}.`);
      if (isLoggingOut.current || cancelled) return;
      
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session?.user) {
        if (loadedUserIdRef.current === session.user.id || inFlightUserIdRef.current === session.user.id) {
          setCurrentUserEmail(session.user.email || null);
          return;
        }
        const nextUserId = session.user.id;
        const nextEmail = session.user.email;
        window.setTimeout(() => {
          void processarSessao(nextUserId, nextEmail);
        }, 0);
      } else if (event === 'SIGNED_OUT') {
        loadedUserIdRef.current = null;
        inFlightUserIdRef.current = null;
        setCurrentUserEmail(null);
        setCurrentUserId(null);
        clearObservabilityUser();
        setIsSystemAdmin(false);
        setUnidades([]);
        setUnidadeAtiva(null);
        setIsAuthLoading(false);
      }
    });

    return () => {
      cancelled = true;
      clearTimeout(fallbackTimer);
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    carregarContagemPendentes();
    const interval = setInterval(carregarContagemPendentes, 30000);
    return () => clearInterval(interval);
  }, [unidadeAtiva]);

  return {
    currentUserEmail,
    currentUserName,
    currentUserPhone,
    setCurrentUserName,
    setCurrentUserPhone,
    currentUserId,
    unidades,
    unidadeAtiva,
    setUnidadeAtiva,
    isAuthLoading,
    handleLogout,
    pendentesCount,
    setUnidades,
    carregarUnidades,
    isSystemAdmin
  };
}
