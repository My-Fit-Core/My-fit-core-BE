# React에서 카카오 로그인 연결하기

카카오 버튼은 Supabase Auth를 호출한다. MAFICO API는 로그인 후 프로필을 읽는다. 프론트의 연결 지점은 [LoginPage.tsx의 handleLogin](https://github.com/My-Fit-Core/My-Fit-Core-Front/blob/bd4edf6ee973ee98a437b69a5024d30ee5d765e5/src/pages/login/LoginPage.tsx)이다. 이 버전은 목업 결과로 이동할 화면을 고른다.

| 설정 | 프론트 담당자가 할 일 |
|---|---|
| Supabase | 같은 시험 프로젝트의 `VITE_SUPABASE_URL`과 `VITE_SUPABASE_PUBLISHABLE_KEY`를 사용한다. |
| 제품 API | 로컬 서버를 실행하고 `VITE_API_BASE_URL=http://127.0.0.1:3000/api/v1`을 설정한다. 아래 예시는 이 주소 뒤에 `/me`를 붙인다. |
| 주소 등록 | 프론트의 실제 복귀 URL을 Supabase Redirect URLs에 등록한다. 프론트 origin을 백엔드 CORS 허용 목록에 등록한다. 카카오 개발자 콘솔에는 Supabase가 제공하는 `/auth/v1/callback` 주소를 등록한다. |

## 1. 버튼에서 로그인 시작

React 웹 앱에서 Supabase 클라이언트 하나를 공유한다. 아래 예시는 앱의 루트로 복귀한다. 라우터는 이 주소에서 세션 확인이 끝날 때까지 로그인 화면으로 이동하지 않아야 한다.

```ts
import { createClient } from '@supabase/supabase-js'

const env = import.meta.env
const supabase = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { flowType: 'pkce', detectSessionInUrl: true },
})

async function startKakaoLogin() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'kakao',
    options: { redirectTo: window.location.origin + '/' },
  })
  if (error) throw error
}
```

## 2. 복귀 후 프로필 읽기

같은 브라우저에서 SDK가 인증 코드를 세션으로 교환한다. 제품 API에는 Supabase 세션의 `access_token`을 보낸다.

```ts
async function getLandingPath() {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  if (!data.session) return '/login'

  const base = env.VITE_API_BASE_URL.replace(/\/$/, '')
  const response = await fetch(base + '/me', {
    headers: { Authorization: 'Bearer ' + data.session.access_token },
  })
  if (!response.ok) throw new Error('프로필 조회 실패 (' + response.status + ')')
  const profile = await response.json()
  if (typeof profile.onboarding_completed !== 'boolean') throw new Error('프로필 응답을 확인하세요.')
  return profile.onboarding_completed ? '/home' : '/onboarding'
}
```

## 3. 연결 시험

| 상황 | 통과 기준 |
|---|---|
| 동의 완료 | 앱 복귀 후 개발자 도구에서 `GET /api/v1/me`의 200 응답을 확인한다. `onboarding_completed`에 따라 홈 또는 온보딩이 열린다. |
| 동의 취소 | 앱이 로그인 화면을 표시하고 다시 시도할 수 있다. |
| 프로필 조회 실패 | 401이면 세션을 확인하고 다시 로그인할 수 있다. 404이면 프로필 조회 오류를 표시한다. |

12월 3일에 시험 프로젝트의 카카오 공급자 활성화를 확인했다. React 제품 화면의 전체 로그인 시험은 남아 있다. [시험 환경과 확인 자료](https://github.com/My-Fit-Core/My-fit-core-BE/pull/22) · [Supabase 카카오 공식 안내](https://supabase.com/docs/guides/auth/social-sign-in/auth-kakao)
