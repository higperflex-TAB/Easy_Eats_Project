import { Redirect } from 'expo-router';

/**
 * There is one restaurant directory: the All Restaurants feed on /home.
 * Keep this path as a redirect so older links still land on the canonical list
 * instead of a second, differently filtered screen.
 */
export default function RestaurantsRoute() {
  return <Redirect href="/home" />;
}
