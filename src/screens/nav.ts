import type { NavigatorScreenParams } from '@react-navigation/native';
import type { Stage } from '../domain/types';

export type TabParams = {
  Today: undefined;
  Jobs: { stage?: Stage } | undefined;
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
