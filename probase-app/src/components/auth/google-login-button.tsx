'use client';

import React from 'react';
import { useGoogleLogin } from '@react-oauth/google';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface GoogleLoginButtonProps {
  onSuccess: (token: string) => void;
  onError: (errorMsg: string) => void;
  isLoading?: boolean;
  className?: string;
  disabled?: boolean;
}

function GoogleLoginButtonInner({
  onSuccess,
  onError,
  isLoading = false,
  className,
  disabled = false,
}: GoogleLoginButtonProps) {
  const loginWithGoogle = useGoogleLogin({
    onSuccess: (tokenResponse) => {
      if (tokenResponse?.access_token) {
        onSuccess(tokenResponse.access_token);
      } else {
        onError('Không nhận được mã truy cập từ Google');
      }
    },
    onError: () => {
      onError('Đăng nhập Google thất bại hoặc cửa sổ đăng nhập đã bị đóng.');
    },
    onNonOAuthError: (nonOAuthError) => {
      if (nonOAuthError.type === 'popup_failed_to_open') {
        onError(
          'Trình duyệt đang chặn cửa sổ đăng nhập Google. Vui lòng cho phép pop-up và thử lại.',
        );
      } else {
        onError('Đăng nhập Google thất bại hoặc cửa sổ đăng nhập đã bị đóng.');
      }
    },
  });

  return (
    <button
      type="button"
      onClick={() => loginWithGoogle()}
      disabled={disabled || isLoading}
      className={cn(
        'group relative flex w-full h-10 items-center justify-center gap-2.5 rounded-lg',
        'bg-white text-neutral-900 hover:bg-neutral-50 shadow-xs hover:shadow-sm border border-neutral-300 hover:border-neutral-400 dark:border-neutral-700/50',
        'text-sm font-medium transition-all duration-200 active:scale-[0.99]',
        'disabled:pointer-events-none disabled:opacity-60 cursor-pointer select-none',
        className,
      )}
    >
      {isLoading ? (
        <>
          <Loader2 className="size-4 animate-spin text-neutral-600 shrink-0" />
          <span className="text-neutral-700">Đang đăng nhập...</span>
        </>
      ) : (
        <>
          <svg
            viewBox="0 0 24 24"
            className="size-4.5 shrink-0"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          <span className="font-medium tracking-tight text-neutral-900">
            Đăng nhập với Gmail dlu
          </span>
        </>
      )}
    </button>
  );
}

export function GoogleLoginButton(props: GoogleLoginButtonProps) {
  const hasClientId = Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);

  if (!hasClientId) {
    return (
      <div className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/10 p-2.5 text-center text-xs text-amber-600 dark:text-amber-400">
        Google Client ID chưa được cấu hình
      </div>
    );
  }

  return <GoogleLoginButtonInner {...props} />;
}
