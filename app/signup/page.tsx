'use client';

import { useRouter } from 'next/navigation';
import { AuthScreen } from '@/components/auth/AuthScreen';

export default function SignUpPage() {
  const router = useRouter();
  return (
    <AuthScreen
      initialMode="signup"
      onAuthenticated={(_user, opts) => {
        router.push(opts?.isNew ? '/?onboarding=1' : '/');
      }}
    />
  );
}
