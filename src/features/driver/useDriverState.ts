import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { setDriverOnline, type DriverState } from './api';

export function useDriverState(uid: string | undefined) {
  const client = useQueryClient();
  const key = ['driver-state', uid];
  const query = useQuery({
    queryKey: key,
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('driver_state')
        .select('*')
        .eq('driver_id', uid!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const mutation = useMutation({
    mutationFn: setDriverOnline,
    onMutate: async (online) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<DriverState | null>(key);
      if (previous) client.setQueryData(key, { ...previous, is_online: online });
      return { previous };
    },
    onError: (_error, _online, context) => client.setQueryData(key, context?.previous),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  return { ...query, toggle: mutation };
}
