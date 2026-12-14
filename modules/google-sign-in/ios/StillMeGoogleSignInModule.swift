import ExpoModulesCore
import GoogleSignIn
import UIKit

public final class StillMeGoogleSignInModule: Module {
  public func definition() -> ModuleDefinition {
    Name("StillMeGoogleSignIn")

    Function("isConfigured") {
      Bundle.main.object(forInfoDictionaryKey: "GIDClientID") as? String != nil &&
        Bundle.main.object(forInfoDictionaryKey: "GIDServerClientID") as? String != nil
    }

    AsyncFunction("signIn") { (nonce: String, promise: Promise) in
      guard let presenter = self.appContext?.utilities?.currentViewController() else {
        promise.reject("ERR_GOOGLE_NO_PRESENTER", "Google Sign-In needs an active view controller.")
        return
      }

      GIDSignIn.sharedInstance.signIn(
        withPresenting: presenter,
        hint: nil,
        additionalScopes: nil,
        nonce: nonce
      ) { result, error in
        if let error = error as NSError? {
          if error.domain == kGIDSignInErrorDomain && error.code == GIDSignInError.canceled.rawValue {
            promise.resolve(nil)
          } else {
            promise.reject("ERR_GOOGLE_SIGN_IN", "Google Sign-In did not complete.")
          }
          return
        }

        guard let user = result?.user, let idToken = user.idToken?.tokenString else {
          promise.reject("ERR_GOOGLE_ID_TOKEN", "Google Sign-In did not return an ID token.")
          return
        }

        promise.resolve(["idToken": idToken, "accessToken": user.accessToken.tokenString])
      }
    }.runOnQueue(.main)

    AsyncFunction("signOut") {
      GIDSignIn.sharedInstance.signOut()
    }.runOnQueue(.main)
  }
}

public final class StillMeGoogleSignInSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    GIDSignIn.sharedInstance.handle(url)
  }
}
