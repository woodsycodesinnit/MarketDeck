import { act, fireEvent, render } from '@testing-library/react-native';
import DiscussScreen from './DiscussScreen';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
}));

describe('DiscussScreen', () => {
  it('shows a clearly marked sample post with interactive upvotes and comments', async () => {
    const screen = await render(<DiscussScreen />);

    expect(screen.getByText('SAMPLE POST · 2h ago')).toBeTruthy();
    expect(screen.getByText('24 upvotes')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Upvote sample post'));
    });
    expect(screen.getByText('25 upvotes')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Show sample comments'));
    });
    expect(screen.getByText('Keeping an eye on earnings dates before making any moves.')).toBeTruthy();
    expect(screen.getByText('Semiconductors are on my list too. Risk management first.')).toBeTruthy();
  });
});
