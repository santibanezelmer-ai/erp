package cloud.operixerp.app

import android.Manifest
import android.content.Context
import android.os.Build
import android.print.PrintAttributes
import android.print.PrintManager
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Puente entre la web (src/lib/capacitor/native-bridge.ts) y la impresora térmica.
 * Los nombres de métodos y parámetros deben coincidir con OperixPrinterPlugin en ese archivo.
 */
@CapacitorPlugin(
    name = "OperixPrinter",
    permissions = [
        Permission(alias = OperixPrinterPlugin.BLUETOOTH, strings = [Manifest.permission.BLUETOOTH_CONNECT])
    ]
)
class OperixPrinterPlugin : Plugin() {

    companion object {
        const val BLUETOOTH = "bluetooth"
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    // La impresora acepta una sola conexión a la vez
    private val turno = Mutex()

    @PluginMethod
    fun listBondedBluetoothPrinters(call: PluginCall) = conBluetooth(call) { listar(call) }

    @PluginMethod
    fun printBluetoothClassic(call: PluginCall) = conBluetooth(call) { imprimirBluetooth(call) }

    @PluginMethod
    fun printTcp(call: PluginCall) = ejecutar(call) {
        OperixPrinterService.printTcp(
            call.getString("host").orEmpty(),
            call.getInt("port") ?: 9100,
            call.getString("dataBase64").orEmpty()
        )
        JSObject().put("success", true)
    }

    @PluginMethod
    fun printCurrentPage(call: PluginCall) {
        val nombre = call.getString("jobName") ?: "Operix_Documento"
        activity.runOnUiThread {
            try {
                val manager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
                manager.print(
                    nombre,
                    bridge.webView.createPrintDocumentAdapter(nombre),
                    PrintAttributes.Builder().build()
                )
                call.resolve(JSObject().put("success", true))
            } catch (e: Exception) {
                call.reject(e.message ?: "No se pudo imprimir", e)
            }
        }
    }

    @PluginMethod
    fun printPdfBase64(call: PluginCall) {
        activity.runOnUiThread {
            try {
                OperixPrinterService.printPdfBase64(
                    activity,
                    call.getString("dataBase64").orEmpty(),
                    call.getString("jobName") ?: "Operix_ERP_PDF"
                )
                call.resolve(JSObject().put("success", true))
            } catch (e: Exception) {
                call.reject(e.message ?: "No se pudo imprimir", e)
            }
        }
    }

    /** Desde Android 12 el Bluetooth exige permiso en tiempo de ejecución. */
    private fun conBluetooth(call: PluginCall, accion: () -> Unit) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            getPermissionState(BLUETOOTH) == PermissionState.GRANTED
        ) {
            accion()
        } else {
            requestPermissionForAlias(BLUETOOTH, call, "alResponderPermiso")
        }
    }

    @PermissionCallback
    private fun alResponderPermiso(call: PluginCall) {
        when {
            getPermissionState(BLUETOOTH) != PermissionState.GRANTED ->
                call.reject("Permite el acceso a dispositivos cercanos para usar la impresora Bluetooth.")
            call.methodName == "printBluetoothClassic" -> imprimirBluetooth(call)
            else -> listar(call)
        }
    }

    private fun listar(call: PluginCall) = ejecutar(call) {
        val lista = JSArray()
        OperixPrinterService.listBondedBluetoothPrinters(context).forEach {
            lista.put(JSObject().put("name", it.name).put("address", it.address).put("type", it.type))
        }
        JSObject().put("devices", lista)
    }

    private fun imprimirBluetooth(call: PluginCall) = ejecutar(call) {
        val direccion = call.getString("address").orEmpty()
        OperixPrinterService.printBluetoothClassic(
            context,
            direccion,
            call.getString("dataBase64").orEmpty()
        )
        JSObject().put("success", true).put("address", direccion)
    }

    private fun ejecutar(call: PluginCall, accion: suspend () -> JSObject) {
        scope.launch {
            try {
                call.resolve(turno.withLock { accion() })
            } catch (e: Exception) {
                call.reject(e.message ?: "No se pudo imprimir", e)
            }
        }
    }

    override fun handleOnDestroy() {
        scope.cancel()
        super.handleOnDestroy()
    }
}
