import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { Message } from '@/hooks/useInbox';
import { MessageBubble } from './MessageBubble';
import type { MessageCluster } from './messageClusters';

const cluster = (minute: number, isOwn: boolean, body: string): MessageCluster => {
  const createdAt = new Date(2026, 11, 28, 9, minute).toISOString();
  return {
    senderId: isOwn ? 'student' : 'joshua', speakerName: isOwn ? 'Sam' : 'Joshua', speakerRoleLabel: isOwn ? 'Student' : 'Instructor',
    speakerInitials: isOwn ? 'S' : 'J', isInstructor: !isOwn, isOwn, showAvatar: !isOwn, createdAt,
    messages: [{ id: body, sender_id: isOwn ? 'student' : 'joshua', body, created_at: createdAt, attachments: [] } as unknown as Message],
  };
};
const show = (minute: number) => render(
  <MemoryRouter><MessageBubble studentStage cluster={cluster(minute, false, 'Friday works.')} follows={cluster(0, true, 'Can we move Friday?')} /></MemoryRouter>,
);

describe('MessageBubble on the student side', () => {
  it('leaves the time off a quick reply, and still says who and when to a screen reader', () => {
    show(2);
    const when = screen.getByText('9:02 AM');
    expect(when).toHaveClass('sr-only');
    expect(when).toHaveTextContent('Joshua, 9:02 AM');
  });

  it('shows the time again after a gap', () => {
    show(20);
    expect(screen.getByText('9:20 AM')).toHaveClass('msg-when');
  });
});
