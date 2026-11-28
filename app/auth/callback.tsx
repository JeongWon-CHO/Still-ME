import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { color, Page } from '../../src/ui';

export default function AuthCallback() {
  const { code, sb_flow_id: flowId } = useLocalSearchParams();
  const { completeGoogle } = useAuth();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (typeof code !== 'string') return;
    let active = true;
    void completeGoogle(
      code,
      typeof flowId === 'string' ? flowId : undefined,
    ).then((success) => {
      if (active && !success) setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [code, completeGoogle, flowId]);

  if (typeof code !== 'string' || failed) return <Redirect href="/login" />;
  return (
    <Page modal>
      <ActivityIndicator
        color={color.ink}
        accessibilityLabel="Google 로그인 확인 중"
      />
    </Page>
  );
}
