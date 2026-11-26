import { useEffect } from 'react';
import type { Session } from '../../shared/types.ts';
import { Form, Input, useForm } from '../components/form.tsx';
import { Logo } from '../components/ui.tsx';
import { request } from '../lib/api.ts';

export function Auth({ setup, onSession }: { setup: boolean; onSession: (s: Session) => void }) {
  const form = useForm({ name: '', email: '', password: '' });
  useEffect(() => {
    document.title = `${setup ? 'Configuração' : 'Entrar'} · Piggy Bank`;
  }, [setup]);
  return (
    <main className="auth">
      <div className="auth__card">
        <Logo />
        <h1>{setup ? 'Configurar o Piggy Bank' : 'Entrar'}</h1>
        <p className="muted">
          {setup
            ? 'Crie a primeira conta de administrador. Depois você pode adicionar outras pessoas.'
            : 'Metas de economia para você e sua família: quanto há, quanto está separado e quanto está livre.'}
        </p>
        <Form form={form} submit={setup ? 'Criar conta' : 'Entrar'} pending={setup ? 'Criando' : 'Entrando'} onSubmit={form.submit(async (v) => {
          onSession(await request<Session>(setup ? '/api/setup' : '/api/login', v));
        })}>
          {setup && <Input name="name" label="Seu nome" autoComplete="name" />}
          <Input name="email" label="E-mail" type="email" autoComplete="username" />
          <Input name="password" label="Senha" type="password" autoComplete={setup ? 'new-password' : 'current-password'}
            hint={setup ? 'Pelo menos 10 caracteres.' : undefined} />
        </Form>
      </div>
    </main>
  );
}
