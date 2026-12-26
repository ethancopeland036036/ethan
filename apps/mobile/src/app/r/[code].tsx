import { Redirect, useLocalSearchParams } from 'expo-router';
/** Invitation link: /r/ABC234 */
export default function RoomLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <Redirect href={{ pathname: '/room/join', params: { code } }} />;
}
