import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TeacherChildAccessBlocked, TeacherDashboard, TeacherLogin } from './TeacherPortal';
import { TeacherDemoDashboard, teacherDemoSessions } from './TeacherDemoDashboard';

describe('teacher portal routes', () => {
  it('renders a credential form without embedding a teacher account', () => {
    const html = renderToStaticMarkup(<TeacherLogin />);
    expect(html).toContain('type="email"');
    expect(html).toContain('type="password"');
    expect(html).not.toContain('teacher-test@example.invalid');
  });

  it('keeps the real dashboard and demo dashboard as separate routes', () => {
    const html = renderToStaticMarkup(<TeacherDashboard />);
    expect(html).toContain('/teacher/demo/child');
    expect(html).not.toContain('demo-01');
  });

  it('keeps the blocked child route pointed to teacher login', () => {
    const html = renderToStaticMarkup(<TeacherChildAccessBlocked />);
    expect(html).toContain('/teacher/login');
  });

  it('keeps demo metrics derived from its static source data', () => {
    expect(teacherDemoSessions).toHaveLength(4);
    expect(teacherDemoSessions.reduce((sum, item) => sum + item.attempts, 0)).toBe(10);
    expect(teacherDemoSessions.filter(item => item.retried)).toHaveLength(2);
  });

  it('keeps demo data separate while exposing same-browser records and a play return link', () => {
    const html = renderToStaticMarkup(<TeacherDemoDashboard />);
    expect(html).toContain('DEMO · 합성 데이터 · 실제 아동 기록이 아닙니다');
    expect(html).toContain('내 체험 놀이 기록');
    expect(html).toContain('이 브라우저에서 직접 한 놀이만 보여요. 위 합성 예시와 별도입니다.');
    expect(html).toContain('href="/play"');
    expect(html).toContain('href="/teacher/login"');
  });
});
