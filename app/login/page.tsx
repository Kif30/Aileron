'use client';

import { useRouter } from 'next/navigation';
import { AuthScreen } from '@/components/auth/AuthScreen';

export default function LoginPage() {
  const router = useRouter();
  return (
    <AuthScreen
      initialMode="login"
      onAuthenticated={(_user, opts) => {
        router.push(opts?.isNew ? '/?onboarding=1' : '/');
      }}
    />
  );
}
