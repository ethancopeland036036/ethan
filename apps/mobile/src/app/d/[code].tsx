import { Redirect, useLocalSearchParams } from 'expo-router';
/** Shared deck link: /d/ABCDE23456 */
export default function DeckLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <Redirect href={{ pathname: '/decks/import', params: { code } }} />;
}
