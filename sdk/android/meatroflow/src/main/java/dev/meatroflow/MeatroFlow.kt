package dev.meatroflow

import android.content.Intent
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId

/**
 * Meatro Flow SDK for Android.
 *
 * Convention: the root view of every screen has the id `screen_<name>`, and every element that navigates has its own id
 * (btn_, tab_, cell_, menu_, link_, card_, fab_, input_). Maestro finds elements by these ids.
 *
 * Compose:
 *   Column(Modifier.mflowScreen("checkout")) {
 *       Button(onClick = onPay, modifier = Modifier.mflowAction("btn_pay")) { ... }
 *   }
 *
 * View XML: no SDK needed, set android:id="@+id/screen_checkout" on the root layout
 * and android:id="@+id/btn_pay" on the button.
 */
object MeatroFlow {
    const val SCREEN_PREFIX = "screen_"
    const val SEED_ARG = "mflow_seed"
    const val LOADING_SUFFIX = "__loading"

    fun screenTag(name: String): String = SCREEN_PREFIX + name

    /** Argument passed by mflow when it opens the app (app.launchArgs in screens.yaml), e.g. "api" → mock server URL. */
    @Suppress("DEPRECATION")
    fun arg(intent: Intent?, key: String): String? = intent?.extras?.get(key)?.toString()

    /** Names of the seeds requested by Maestro (launchApp.arguments.mflow_seed = "login,cart_has_item"). */
    fun seeds(intent: Intent?): List<String> =
        intent?.getStringExtra(SEED_ARG)?.split(',')?.map { it.trim() }?.filter { it.isNotEmpty() } ?: emptyList()

    /**
     * Load test data instead of tapping through the UI (subflows with `seed: true` in screens.yaml).
     * Call in Activity.onCreate of the debug build, before setContent, when savedInstanceState == null:
     *
     *   if (BuildConfig.DEBUG && savedInstanceState == null) MeatroFlow.seed(intent) { name ->
     *       when (name) {
     *           "login" -> session.signInTestUser()
     *           "cart_has_item" -> cart.add("DEMO-001")
     *       }
     *   }
     *
     * Seeds should run synchronously (or block until done) so the first screen already has the data. Returns the seeds that ran.
     */
    fun seed(intent: Intent?, run: (String) -> Unit): List<String> = seeds(intent).onEach(run)

    const val API_ARG = "api"
    @Volatile private var api: String? = null

    /**
     * API address: the mock server while mflow captures (app.mock in screens.yaml), normally [fallback].
     * Call first in Activity.onCreate of the debug build, before Retrofit/OkHttp is created; the client code then calls apiBase(fallback):
     *
     *   MeatroFlow.apiBase(intent, BuildConfig.API_URL)          // MainActivity.onCreate
     *   Retrofit.Builder().baseUrl(MeatroFlow.apiBase(BuildConfig.API_URL))
     *
     * The mock server uses http://localhost (mflow runs adb reverse): the debug build must allow cleartext to localhost/10.0.2.2.
     */
    fun apiBase(intent: Intent?, fallback: String): String {
        arg(intent, API_ARG)?.let { api = it }
        return apiBase(fallback)
    }

    fun apiBase(fallback: String): String {
        val v = api ?: return fallback
        return if (fallback.endsWith("/") && !v.endsWith("/")) "$v/" else v
    }
}

/**
 * Marks the root view of a screen. Also turns on testTagsAsResourceId for the whole subtree,
 * so Maestro sees testTag as a resource-id (needed by mflowAction inside it).
 * Dialogs and bottom sheets are separate windows: put mflowScreen on their root view too.
 *
 * If the screen gets data from an API, pass `loading`. While loading the id is screen_<name>__loading, so Maestro
 * waits for the data before it considers the screen reached (and captures it):
 *   Column(Modifier.mflowScreen("orders", loading = state.isLoading)) { ... }
 */
@OptIn(ExperimentalComposeUiApi::class)
fun Modifier.mflowScreen(name: String, loading: Boolean = false): Modifier =
    this
        .semantics { testTagsAsResourceId = true }
        .testTag(MeatroFlow.screenTag(name) + if (loading) MeatroFlow.LOADING_SUFFIX else "")

/** Marks an element that navigates (button, tab, list item...). */
fun Modifier.mflowAction(id: String): Modifier = this.testTag(id)
