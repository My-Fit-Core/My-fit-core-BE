# React에서 카카오 로그인 연결하기

카카오 버튼은 Supabase Auth를 호출한다. MAFICO API는 로그인 후 프로필을 읽는다. 프론트의 연결 지점은 [LoginPage.tsx의 handleLogin](https://github.com/My-Fit-Core/My-Fit-Core-Front/blob/bd4edf6ee973ee98a437b69a5024d30ee5d765e5/src/pages/login/LoginPage.tsx)이다. 이 버전은 목업 결과로 이동할 화면을 고른다.

| 설정 | 프론트 담당자가 할 일 |
|---|---|
| Supabase | 같은 시험 프로젝트의 `VITE_SUPABASE_URL`과 `VITE_SUPABASE_PUBLISHABLE_KEY`를 사용한다. |
| 제품 API | 로컬 서버를 실행하고 `VITE_API_BASE_URL=http://127.0.0.1:3000/api/v1`을 설정한다. 아래 예시는 이 주소 뒤에 `/me`를 붙인다. |
| 주소 등록 | 프론트의 실제 복귀 URL을 Supabase Redirect URLs에 등록한다. 프론트 origin을 백엔드 CORS 허용 목록에 등록한다. 카카오 개발자 콘솔에는 Supabase가 제공하는 `/auth/v1/callback` 주소를 등록한다. |

## 첫 로그인 때 계정이 생기는 시점

| 순서 | 담당 | 동작 |
|---|---|---|
| 1 | 프론트 | 카카오 버튼에서 Supabase SDK를 호출한다. 사용자가 카카오에서 인증과 동의를 마친다. |
| 2 | Supabase Auth | 카카오 로그인 정보를 Supabase 사용자와 연결한다. 새 사용자이면 `auth.users`에 계정을 만든다. 이미 연결한 사용자이면 기존 사용자 ID를 사용한다. |
| 3 | DB | 새 계정 행을 추가하면 `auth_user_profile` 트리거가 같은 트랜잭션에서 `public.create_profile()`을 실행한다. 이 함수는 `public.profiles.id`에 새 계정의 UUID를 넣는다. DB가 `onboarding_completed`의 기본값을 `false`로 설정한다. 프로필 생성에는 이메일이나 닉네임이 필요하지 않다. |
| 4 | 프론트 | 앱 복귀 후 Supabase 세션의 `access_token`을 읽는다. 이 토큰을 Bearer 헤더에 담아 `GET /api/v1/me`를 호출한다. |
| 5 | MAFICO 백엔드 | `/auth/v1/user`로 토큰을 검증한다. 응답의 Supabase 사용자 UUID로 본인 프로필을 조회한다. 저장된 `onboarding_completed` 값을 반환한다. |

`getMe`는 읽기 작업이다. 반복 호출해도 계정 수와 온보딩 상태는 그대로다. 이전에 가입한 사용자도 온보딩을 끝내지 않았으면 `false`를 받는다. 인증은 성공했지만 프로필 행이 없으면 서버는 `404 PROFILE_NOT_FOUND`를 반환한다. 앱은 오류를 표시한다. [DB 트리거](../backend/supabase/migrations/202609270001_core.sql#L124) · [프로필 조회](../backend/lib/profile.js#L57)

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
