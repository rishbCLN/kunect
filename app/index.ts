import { registerRootComponent } from 'expo';

import App from './App';
// Defines the background share task. It has to exist before any screen loads, because the phone
// can start Kunect with no screen just to run it.
import './src/lib/background';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
