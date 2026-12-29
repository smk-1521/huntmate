import Ionicons from '@expo/vector-icons/Ionicons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import type { ComponentProps } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { s } from './src/components/ui';
import { LockProvider } from './src/lock';
import { AgentScreen } from './src/screens/AgentScreen';
import { JobDetailScreen } from './src/screens/JobDetailScreen';
import { JobFormScreen } from './src/screens/JobFormScreen';
import { JobsScreen } from './src/screens/JobsScreen';
import { MatchScreen } from './src/screens/MatchScreen';
import type { RootParams, TabParams } from './src/screens/nav';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { StoreProvider, useStore } from './src/store';
import { color, MAX_WIDTH, TOUCH } from './src/theme';

const Stack = createNativeStackNavigator<RootParams>();
const Tab = createBottomTabNavigator<TabParams>();

const navTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: color.ink, background: color.bg, card: color.surface, text: color.ink, border: color.line, notification: color.due },
};

const ICONS: Record<keyof TabParams, ComponentProps<typeof Ionicons>['name']> = {
  Today: 'today-outline',
  Jobs: 'briefcase-outline',
  Agent: 'chatbubble-outline',
  Match: 'git-compare-outline',
};

function SettingsButton() {
  const nav = useNavigation();
  return (
    <Pressable
      testID="open-settings"
      accessibilityRole="button"
      accessibilityLabel="Settings"
      onPress={() => nav.navigate('Settings')}
      style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', marginRight: 4 }}
    >
      <Ionicons name="settings-outline" size={22} color={color.ink} />
    </Pressable>
  );
}

function Tabs() {
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerRight: () => <SettingsButton />,
        headerTitleAlign: 'left',
        headerTitleStyle: { fontWeight: '800', fontSize: 20 },
        headerShadowVisible: false,
        tabBarActiveTintColor: color.ink,
        tabBarInactiveTintColor: color.muted,
        tabBarLabelPosition: 'below-icon',
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarHideOnKeyboard: true,
        tabBarStyle: { height: 72 + insets.bottom, paddingTop: 6 },
        tabBarIcon: ({ color: tint, size }) => <Ionicons name={ICONS[route.name]} size={size} color={tint} />,
      })}
    >
      <Tab.Screen name="Today" component={TodayScreen} />
      <Tab.Screen name="Jobs" component={JobsScreen} />
      <Tab.Screen name="Agent" component={AgentScreen} />
      <Tab.Screen name="Match" component={MatchScreen} />
    </Tab.Navigator>
  );
}

function Root() {
  const { ready } = useStore();
  if (!ready) {
    return (
      <View style={[s.screen, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={s.body}>Loading your jobs</Text>
      </View>
    );
  }
  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{ headerTitleStyle: { fontWeight: '800' }, headerShadowVisible: false }}>
        <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false, title: 'HuntMate' }} />
        <Stack.Screen name="JobDetail" component={JobDetailScreen} options={{ title: 'Job' }} />
        <Stack.Screen name="JobForm" component={JobFormScreen} options={{ title: 'Add a job' }} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider style={{ backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <View style={{ flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>
        <StoreProvider>
          <LockProvider>
            <Root />
          </LockProvider>
        </StoreProvider>
      </View>
    </SafeAreaProvider>
  );
}
