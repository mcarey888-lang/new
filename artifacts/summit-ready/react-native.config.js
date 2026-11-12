// Android-only preparation: keep AppsFlyer out of iOS autolinking.
module.exports = {
  dependencies: {
    "react-native-appsflyer": { platforms: { ios: null } },
  },
};
