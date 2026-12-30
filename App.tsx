import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import Ionicons from '@expo/vector-icons/Ionicons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountProvider } from './src/account';
import { Logo } from './src/components/Bars';
import { IconButton, s, type IconName } from './src/components/ui';
import { LockProvider } from './src/lock';
import { AgentScreen } from './src/screens/AgentScreen';
import { JobDetailScreen } from './src/screens/JobDetailScreen';
import { JobFormScreen } from './src/screens/JobFormScreen';
import { JobsScreen } from './src/screens/JobsScreen';
import { MatchScreen } from './src/screens/MatchScreen';
import type { RootParams, TabParams } from './src/screens/nav';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { StoreProvider, useStore } from './src/store';
import { color, font, MAX_WIDTH } from './src/theme';

const Stack = createNativeStackNavigator<RootParams>();
const Tab = createBottomTabNavigator<TabParams>();

const navTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: color.ink, background: color.bg, card: color.surface, text: color.ink, border: color.line, notification: color.due },
};

const ICONS: Record<keyof TabParams, [IconName, IconName]> = {
  Today: ['today-outline', 'today'],
  Jobs: ['briefcase-outline', 'briefcase'],
  Agent: ['sparkles-outline', 'sparkles'],
  Match: ['git-compare-outline', 'git-compare'],
};

function SettingsButton() {
  const nav = useNavigation();
  return <IconButton icon="settings-outline" label="Settings" testID="open-settings" onPress={() => nav.navigate('Settings')} />;
}

function Tabs() {
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerRight: () => <SettingsButton />,
        headerTitleAlign: 'left',
        headerTitleStyle: { fontFamily: font.display, fontSize: 24 },
        headerStyle: { backgroundColor: color.bg },
        headerShadowVisible: false,
        tabBarActiveTintColor: color.ink,
        tabBarInactiveTintColor: color.muted,
        tabBarLabelPosition: 'below-icon',
        tabBarLabelStyle: { fontFamily: font.semi, fontSize: 12 },
        tabBarHideOnKeyboard: true,
        tabBarStyle: { height: 68 + insets.bottom, paddingTop: 6, borderTopColor: color.line, elevation: 0 },
        tabBarIcon: ({ color: tint, focused }) => <Ionicons name={ICONS[route.name][focused ? 1 : 0]} size={23} color={tint} />,
      })}
    >
      <Tab.Screen name="Today" component={TodayScreen} options={{ headerShown: false }} />
      <Tab.Screen name="Jobs" component={JobsScreen} />
      <Tab.Screen name="Agent" component={AgentScreen} />
      <Tab.Screen name="Match" component={MatchScreen} />
    </Tab.Navigator>
  );
}

function Root() {
  const { ready, welcomed } = useStore();
  if (!ready) {
    return (
      <View style={[s.screen, { alignItems: 'center', justifyContent: 'center' }]}>
        <Logo />
      </View>
    );
  }
  if (!welcomed) {
    return (
      <>
        <StatusBar style="light" />
        <WelcomeScreen />
      </>
    );
  }
  return (
    <View style={{ flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>
    <StatusBar style="dark" />
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{ headerTitleStyle: { fontFamily: font.bold, fontSize: 18 }, headerStyle: { backgroundColor: color.bg }, headerShadowVisible: false }}>
        <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false, title: 'HuntMate' }} />
        <Stack.Screen name="JobDetail" component={JobDetailScreen} options={{ title: '' }} />
        <Stack.Screen name="JobForm" component={JobFormScreen} options={{ title: 'Add a job' }} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
      </Stack.Navigator>
    </NavigationContainer>
    </View>
  );
}

export default function App() {
  const [loaded, fontError] = useFonts({ BricolageGrotesque_700Bold, Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold });
  // If a font cannot load, the app still opens with the phone's own font.
  if (!loaded && !fontError) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  return (
    <SafeAreaProvider style={{ backgroundColor: color.bg }}>
      <StoreProvider>
        <AccountProvider>
          <LockProvider>
            <Root />
          </LockProvider>
        </AccountProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
