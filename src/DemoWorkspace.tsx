import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { ApiError, setRequestAdapter } from './api';
import { DemoRequestError, demoRequest } from './demoBackend';
import './styles.css';
import './review-workspace.css';

// The advanced demo uses a browser-local API adapter.
setRequestAdapter(async <T,>(path: string, options?: RequestInit): Promise<T> => {
  try {
    return await demoRequest<T>(path, options);
  } catch (error) {
    if (error instanceof DemoRequestError) throw new ApiError(error.status, error.message);
    throw error;
  }
});

const client = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, refetchOnWindowFocus: true, networkMode: 'always' },
    mutations: { networkMode: 'always' },
  },
});

export default function DemoWorkspace() {
  return <QueryClientProvider client={client}><App /></QueryClientProvider>;
}
