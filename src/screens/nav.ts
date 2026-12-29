import type { NavigatorScreenParams } from '@react-navigation/native';

export type TabParams = {
  Today: undefined;
  Jobs: undefined;
  Agent: { prompt?: string } | undefined;
  Match: undefined;
};
export type RootParams = {
  Tabs: NavigatorScreenParams<TabParams> | undefined;
  JobDetail: { id: string };
  JobForm: { id?: string } | undefined;
  Settings: undefined;
};

declare global {
  // React Navigation reads this to type useNavigation() everywhere.
  namespace ReactNavigation {
    interface RootParamList extends RootParams {}
  }
}
