/**
 * 핵심 흐름 자동 시험. 배포 전에 CI에서 실행하고, 하나라도 실패하면 배포하지 않는다.
 *
 * 1. 옛 기기 DB(v1 스키마, 기록 1개)에서 최신 버전으로 업그레이드되어 기록이 보이는가
 * 2. 헬스장 선택 -> 지난번 루틴 불러오기 -> 기록(저장 알림) -> 종목 추가 -> 새 기구 등록, 세트 표에 소수 무게 -> 아래 운동 끝내기 -> 요약
 * 3. 다시 열어 수정 -> 종료, 기록 삭제, 진행 중 기록 삭제
 * 3-1. 운동 직후 분석(직전 수행·같은 부위 비교), 종목 상세(추이 그래프, 개인 기록), 점검 탭의 추이·월간·종목 보기
 * 4. 휴대폰 뒤로 가기: 시트는 닫히고 화면은 남는다, 요약에서 뒤로 가도 끝난 운동 화면으로 튕기지 않는다,
 *    아래 탭 이동은 기록을 쌓지 않아 뒤로 가기가 하위 화면 -> 탭 -> 홈 순서로 한 단계씩 간다
 * 5. 그동안 화면 오류나 앱 오류 기록이 하나도 없는가
 *
 * 사용: npm run build && npm run e2e   (BASE_PATH로 빌드했다면 같은 값으로 실행)
 */
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'

const BASE = process.env.BASE_PATH ?? '/'
const PORT = 4300 + Math.floor(Math.random() * 500)
const ORIGIN = `http://127.0.0.1:${PORT}`
const APP = `${ORIGIN}${BASE}`

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'pipe' })
const stop = () => server.kill()
process.on('exit', stop)

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(APP)).ok) return
    } catch {
      // 아직 뜨지 않음
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('미리보기 서버가 뜨지 않았습니다.')
}

let step = ''
const problems = []
function check(cond, msg) {
  if (!cond) throw new Error(`[${step}] ${msg}`)
}

await waitForServer()
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`)
})
page.on('dialog', (d) => d.accept())
await page.route(`${ORIGIN}/__seed`, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>seed</title>' }))
const text = async () => (await page.locator('main').innerText()).replace(/\s+/g, ' ')

try {
  step = '옛 DB 업그레이드'
  await page.goto(`${ORIGIN}/__seed`)
  await page.evaluate(async () => {
    const day = 86400000
    const t = Date.now() - day
    const date = new Date(t + 9 * 3600000).toISOString().slice(0, 10)
    const rows = {
      gyms: [{ id: 'g1', name: '회사', order: 0, createdAt: t, updatedAt: t }],
      exercises: [
        { id: 'x1', name: '레그 익스텐션', aliases: [], bodyPart: '하체', unilateral: false, createdAt: t, updatedAt: t },
        { id: 'x2', name: '바벨 컬', aliases: [], bodyPart: '팔', unilateral: false, createdAt: t, updatedAt: t },
      ],
      equipment: [
        { id: 'q1', gymId: 'g1', exerciseId: 'x1', loadType: 'kg', step: 5, order: 0, active: true, createdAt: t, updatedAt: t },
        { id: 'q2', gymId: 'g1', exerciseId: 'x2', loadType: 'kg', step: 2.5, order: 1, active: true, createdAt: t, updatedAt: t },
      ],
      sessions: [{ id: 's1', date, slot: 'lunch', gymId: 'g1', bodyParts: ['하체'], startedAt: t, endedAt: t + 3600000, createdAt: t, updatedAt: t }],
      entries: [{ id: 'e1', sessionId: 's1', equipmentId: 'q1', order: 0, status: 'done', completedAt: t + 600000, createdAt: t, updatedAt: t }],
      sets: [0, 1, 2].map((i) => ({ id: `t${i}`, entryId: 'e1', index: i, weight: 30, unit: 'kg', reps: 15, side: 'both' })),
    }
    const indexes = {
      gyms: ['order'],
      exercises: ['name'],
      equipment: ['gymId', 'exerciseId', 'order'],
      sessions: ['date', 'gymId', 'endedAt', 'startedAt'],
      entries: ['sessionId', 'equipmentId', 'completedAt'],
      sets: ['entryId'],
    }
    await new Promise((resolve, reject) => {
      // Dexie version(1) = IndexedDB 버전 10
      const req = indexedDB.open('helgi', 10)
      req.onupgradeneeded = () => {
        for (const [name, idx] of Object.entries(indexes)) {
          const store = req.result.createObjectStore(name, { keyPath: 'id' })
          for (const i of idx) store.createIndex(i, i)
        }
      }
      req.onsuccess = () => {
        const tx = req.result.transaction(Object.keys(rows), 'readwrite')
        for (const [name, list] of Object.entries(rows)) for (const r of list) tx.objectStore(name).put(r)
        tx.oncomplete = () => {
          req.result.close()
          resolve()
        }
        tx.onerror = () => reject(tx.error)
      }
      req.onerror = () => reject(req.error)
    })
  })
  await page.goto(`${APP}#/history`)
  await page.getByText('1종목').waitFor({ timeout: 10000 })
  const version = await page.evaluate(() => new Promise((r) => (indexedDB.open('helgi').onsuccess = (e) => (r(e.target.result.version), e.target.result.close()))))
  check(version >= 40, `DB 버전이 올라가지 않음: ${version}`)

  step = '운동 시작과 지난번 루틴'
  await page.goto(`${APP}#/`)
  await page.locator('button', { hasText: '회사' }).first().click()
  await page.locator('button', { hasText: /^하체$/ }).click()
  await page.locator('button', { hasText: /^시작$/ }).click()
  await page.waitForURL(/#\/session\/[^/]+$/)
  await page.getByText('레그 익스텐션').first().waitFor()
  check((await text()).includes('지난번'), '지난번 기록이 보이지 않음')

  step = '뒤로 가기로 시트 닫기'
  const sessionUrl = page.url()
  await page.locator('button', { hasText: '종목 추가' }).click()
  await page.getByPlaceholder('이름이나 별칭으로 검색').waitFor()
  await page.waitForFunction(() => history.state?.usr?.sheet)
  await page.goBack()
  await page.getByPlaceholder('이름이나 별칭으로 검색').waitFor({ state: 'detached' })
  check(page.url() === sessionUrl, `시트를 닫으려다 화면을 떠남: ${page.url()}`)
  await page.locator('button', { hasText: '종목 추가' }).click()
  await page.locator('button', { hasText: /^닫기$/ }).click()
  await page.waitForTimeout(300)
  check(page.url() === sessionUrl, `닫기 버튼 후 화면이 바뀜: ${page.url()}`)

  step = '기록과 종목 추가'
  await page.locator('button', { hasText: '이대로 완료' }).click()
  await page.getByRole('status').filter({ hasText: '저장됨' }).waitFor({ timeout: 3000 })
  await page.locator('button', { hasText: '종목 추가' }).click()
  await page.locator('ul.divide-y li button', { hasText: '바벨 컬' }).click()
  await page.locator('button', { hasText: '이대로 완료' }).click()
  await page.waitForTimeout(300)

  step = '새 기구 등록하고 추가'
  await page.locator('button', { hasText: '종목 추가' }).click()
  await page.getByPlaceholder('이름이나 별칭으로 검색').fill('케이블 크런치')
  await page.locator('button', { hasText: '목록에 없는 기구 등록' }).click()
  await page.locator('button', { hasText: '등록하고 추가' }).click()
  await page.getByPlaceholder('이름이나 별칭으로 검색').waitFor({ state: 'detached', timeout: 3000 })
  check(page.url() === sessionUrl, `기구 등록 후 화면이 바뀜: ${page.url()}`)
  await page.getByText('이 기구의 첫 기록입니다').waitFor({ timeout: 3000 }).catch(() => {})
  check((await text()).includes('케이블 크런치'), '등록한 기구가 운동에 추가되지 않음')

  step = '무게 직접 입력(소수점)'
  const weight = page.locator('input[inputmode="decimal"]').first()
  await weight.click()
  await weight.pressSequentially('12.5')
  check((await weight.inputValue()) === '12.5', `무게 입력이 ${await weight.inputValue()}로 바뀜`)
  // 세트 표: 첫 세트를 고치면 아래에서 같은 값이던 세트도 함께 바뀐다
  const lastWeight = page.locator('input[aria-label="5세트 kg"]')
  check((await lastWeight.inputValue()) === '12.5', `아래 세트 무게가 따라 바뀌지 않음: ${await lastWeight.inputValue()}`)
  await page.locator('button', { hasText: '이대로 완료' }).click()
  await page.getByText('12.5kg').first().waitFor({ timeout: 3000 })

  step = '한글 조합 중 이름으로 기구 등록'
  // 폰 한글 키보드처럼 입력 이벤트 없이 칸에만 글자가 들어간 상태. 버튼이 흐리지 않고 칸의 값으로 등록되어야 한다.
  await page.locator('button', { hasText: '종목 추가' }).click()
  await page.locator('button', { hasText: '목록에 없는 기구 등록' }).click()
  await page.getByPlaceholder('예: 레그 컬').evaluate((el) => {
    el.value = '케이블 킥백'
  })
  const register = page.locator('button', { hasText: '등록하고 추가' })
  check(!(await register.isDisabled()), '이름이 있는데 등록 버튼이 흐림')
  await register.click()
  await page.getByText('이 기구의 첫 기록입니다').waitFor({ timeout: 3000 }).catch(() => {})
  check((await text()).includes('케이블 킥백'), '조합 중 이름으로 등록되지 않음')
  await page.locator('button', { hasText: '이대로 완료' }).click()
  await page.waitForTimeout(300)

  step = '종료와 요약'
  await page.getByText('모든 종목을 기록했습니다').waitFor({ timeout: 3000 })
  await page.locator('#finish-session').click()
  await page.waitForURL(/\/summary$/)
  await page.getByText('다시 열어 수정').waitFor()
  check((await text()).includes('바벨 컬'), '요약에 추가한 종목이 없음')
  const summaryUrl = page.url()

  step = '요약에서 뒤로 가기'
  await page.goBack()
  await page.waitForTimeout(500)
  check(!/\/session\//.test(page.url()), `요약에서 뒤로 갔는데 운동 화면에 갇힘: ${page.url()}`)
  await page.goto(summaryUrl)
  await page.getByText('다시 열어 수정').waitFor()

  step = '운동 직후 분석과 종목 상세'
  {
    const insight = page.locator('section[aria-label="이번 운동 성과"]')
    await insight.waitFor({ timeout: 5000 })
    const t = await insight.innerText()
    check(t.includes('직전 하체 운동'), `직전 같은 부위 비교가 없음: ${t}`)
    check(t.includes('직전 수행 대비'), `직전 수행 대비 진행이 없음: ${t}`)
    await page.locator('main a', { hasText: '레그 익스텐션' }).first().click()
    await page.waitForURL(/#\/exercise\//)
    await page.getByText('개인 기록').waitFor({ timeout: 5000 })
    const detail = await text()
    check(detail.includes('기록 2회'), `종목 상세에 끝낸 기록 2회가 보이지 않음: ${detail.slice(0, 200)}`)
    check((await page.locator('main svg[role="img"]').count()) === 1, '종목 상세에 추이 그래프가 없음')
    await page.locator('main button', { hasText: /^볼륨$/ }).click()
    await page.goBack()
    await page.waitForURL(/\/summary$/)
  }

  step = '다시 열어 수정'
  await page.locator('button', { hasText: '다시 열어 수정' }).click()
  await page.waitForURL(/#\/session\/[^/]+$/)
  await page.locator('header button', { hasText: /^종료$/ }).click()
  await page.waitForURL(/\/summary$/)

  step = '기록 삭제'
  await page.goto(summaryUrl)
  await page.locator('button', { hasText: '기록 삭제' }).click()
  await page.waitForURL(/#\/history$/)
  await page.waitForTimeout(300)
  check(!(await text()).includes('2종목'), '삭제한 기록이 남아 있음')

  step = '진행 중 기록 삭제'
  await page.goto(`${APP}#/`)
  await page.locator('button', { hasText: '회사' }).first().click()
  await page.locator('button', { hasText: /^시작$/ }).click()
  await page.waitForURL(/#\/session\/[^/]+$/)
  await page.goBack()
  await page.waitForURL((u) => u.hash === '#/' || u.hash === '', { timeout: 5000 })
  check(!(await page.getByPlaceholder('이름이나 별칭으로 검색').count()), '홈에 시트가 남아 있음')
  await page.goForward()
  await page.waitForURL(/#\/session\/[^/]+$/)
  await page.locator('button', { hasText: '기록 삭제' }).click()
  await page.waitForURL(/#\/history$/)
  await page.waitForTimeout(300)
  check(!(await text()).includes('진행 중'), '진행 중 기록이 남아 있음')

  step = '지난 날짜 기록 추가'
  {
    await page.goto(`${APP}#/history`)
    await page.locator('button', { hasText: '+ 기록 추가' }).click()
    const past = await page.evaluate(() => {
      const d = new Date()
      d.setDate(d.getDate() - 2)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    })
    await page.getByLabel('날짜').fill(past)
    await page.locator('button', { hasText: /^점심$/ }).click()
    await page.locator('button', { hasText: '이 날짜로 기록 시작' }).click()
    await page.waitForURL(/#\/session\/[^/]+$/)
    const pastId = page.url().split('/').pop()
    await page.getByText('지난 날짜').waitFor({ timeout: 3000 })
    // 하루 전(시드) 기록은 고른 날짜보다 뒤라서 지난번 값으로 쓰지 않는다.
    await page.locator('button', { hasText: '종목 추가' }).click()
    await page.locator('ul.divide-y li button', { hasText: '레그 익스텐션' }).click()
    await page.getByText('이 기구의 첫 기록입니다').waitFor({ timeout: 3000 })
    await page.locator('button', { hasText: '이대로 완료' }).click()
    await page.getByText('모든 종목을 기록했습니다').waitFor({ timeout: 3000 })
    await page.locator('#finish-session').click()
    await page.waitForURL(/\/summary$/)
    await page.getByText('다시 열어 수정').waitFor()
    const [m, d] = past.split('-').slice(1).map(Number)
    check((await text()).includes(`${m}.${d}`), `요약에 고른 날짜(${m}.${d})가 없음`)
    const saved = await page.evaluate(
      (id) =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('helgi')
          req.onsuccess = () => {
            const tx = req.result.transaction(['sessions', 'entries'], 'readonly')
            const out = {}
            tx.objectStore('sessions').get(id).onsuccess = (e) => (out.session = e.target.result)
            tx.objectStore('entries').getAll().onsuccess = (e) => (out.entries = e.target.result)
            tx.oncomplete = () => (req.result.close(), resolve(out))
            tx.onerror = () => reject(tx.error)
          }
        }),
      pastId,
    )
    const mine = saved.entries.find((e) => e.sessionId === pastId)
    const seeded = saved.entries.find((e) => e.id === 'e1')
    check(saved.session?.date === past, `세션 날짜가 ${saved.session?.date}`)
    check(saved.session && saved.session.endedAt - saved.session.startedAt === 3600000, '지난 날짜 세션의 끝 시각이 시작 후 1시간이 아님')
    check(mine && seeded && mine.completedAt < seeded.completedAt, '지난 날짜 기록이 최근 기록보다 뒤로 저장됨')
    // 기록 탭에서 날짜 순서: 하루 전 기록이 그제 기록보다 위
    await page.goto(`${APP}#/history`)
    await page.getByText(`${m}.${d}`).first().waitFor()
    const listText = await text()
    check(listText.indexOf(`${m}.${d}`) > listText.indexOf('1종목'), '기록 탭에서 지난 날짜 기록이 날짜 순으로 놓이지 않음')
  }

  step = '탭 이동과 뒤로 가기'
  {
    // 앱을 처음 연 것처럼 새 문서로 연다(앞선 시험의 해시 이동 기록과 섞이지 않게).
    const tab = page
    await tab.goto('about:blank')
    await tab.goto(`${APP}#/`)
    await tab.getByText('오늘 어디서 운동하나요?').waitFor()
    const hash = () => new URL(tab.url()).hash.replace(/^#/, '') || '/'
    const nav = (label) => tab.locator('nav a', { hasText: label }).click()
    const settle = async (expect) => {
      await tab.waitForFunction((h) => (location.hash.replace(/^#/, '') || '/') === h, expect, { timeout: 3000 })
      await tab.waitForTimeout(150)
    }
    const startLength = await tab.evaluate(() => history.length)

    for (const [label, path] of [['기록', '/history'], ['점검', '/weekly'], ['헬스장', '/gyms'], ['설정', '/settings']]) {
      await nav(label)
      await settle(path)
    }
    check((await tab.evaluate(() => history.length)) === startLength + 1, '탭을 누를 때마다 기록이 쌓임')
    await tab.goBack()
    await settle('/')
    check(hash() === '/', `탭에서 뒤로 갔는데 홈이 아님: ${hash()}`)

    // 헬스장 -> 헬스장 상세 -> 뒤로: 헬스장 목록 -> 뒤로: 홈
    await nav('헬스장')
    await settle('/gyms')
    await tab.locator('a[href*="#/gyms/"]').first().click()
    await tab.waitForURL(/#\/gyms\/[^/]+$/)
    await tab.goBack()
    await settle('/gyms')
    await tab.goBack()
    await settle('/')

    // 하위 화면에서 다른 탭으로 가면 하위 화면은 걷히고, 뒤로 가면 홈
    await nav('헬스장')
    await settle('/gyms')
    await tab.locator('a[href*="#/gyms/"]').first().click()
    await tab.waitForURL(/#\/gyms\/[^/]+$/)
    await nav('기록')
    await settle('/history')
    await tab.goBack()
    await settle('/')

    // 하위 화면에서 홈 탭: 맨 아래 홈으로 돌아간다
    await nav('헬스장')
    await settle('/gyms')
    await tab.locator('a[href*="#/gyms/"]').first().click()
    await tab.waitForURL(/#\/gyms\/[^/]+$/)
    await nav('홈')
    await settle('/')
    check((await tab.evaluate(() => history.state?.idx)) === 0, '홈 탭을 눌렀는데 기록이 남아 있음')

    // 점검 -> 몸 상태 -> 점검으로: 기록이 쌓이지 않고 점검으로 돌아간다
    await nav('점검')
    await settle('/weekly')
    await tab.locator('a', { hasText: '인바디 기록' }).click()
    await settle('/body')
    await tab.locator('a', { hasText: '점검으로' }).click()
    await settle('/weekly')
    await tab.goBack()
    await settle('/')

    // 점검 탭의 보기 바꾸기(추이, 월간, 종목)는 기록을 쌓지 않고, 종목 상세에서 뒤로 오면 보던 보기로 돌아온다
    await nav('점검')
    await settle('/weekly')
    const before = await tab.evaluate(() => history.length)
    const view = (label) => tab.locator('[role="tablist"] button', { hasText: label }).click()
    await view('추이')
    await settle('/weekly?v=trend')
    await tab.getByText('주별 과부하율').first().waitFor()
    check((await tab.locator('main').innerText()).includes('근육별 주간 세트'), '추이 화면에 근육별 주간 세트가 없음')
    await view('월간')
    await settle('/weekly?v=month')
    await tab.getByText('월간 리포트').waitFor()
    // 시드 기록(어제, 그제)이 이번 달에 들어가는 날에만 달력 표시를 확인한다.
    if (new Date().getDate() > 2) check((await tab.locator('main button[aria-label*="운동 1회"]').count()) >= 1, '달력에 운동한 날이 표시되지 않음')
    await view('종목')
    await settle('/weekly?v=exercises')
    check((await tab.evaluate(() => history.length)) === before, '점검 보기를 바꿀 때 기록이 쌓임')
    await tab.locator('main a[href*="#/exercise/"]', { hasText: '레그 익스텐션' }).click()
    await tab.waitForURL(/#\/exercise\//)
    await tab.getByText('개인 기록').waitFor()
    await tab.goBack()
    await settle('/weekly?v=exercises')
    await tab.goBack()
    await settle('/')
  }

  step = '오류 기록 없음'
  const logged = await page.evaluate(() => localStorage.getItem('helgi.errors'))
  check(!logged || logged === '[]', `앱 오류 기록: ${logged}`)
  check(problems.length === 0, problems.join('\n'))
  console.log('e2e 통과')
} catch (err) {
  console.error(`e2e 실패: ${err.message}`)
  if (problems.length) console.error(problems.join('\n'))
  await page.screenshot({ path: 'e2e-failure.png' }).catch(() => {})
  process.exitCode = 1
} finally {
  await browser.close()
  stop()
}
process.exit()
