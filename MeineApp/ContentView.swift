import SwiftUI

// Der Hauptbildschirm der App.
// Tipp: Ändere hier Texte, Farben oder Zahlen und starte dann den Build.
struct ContentView: View {
    // Ein Zähler, der sich merkt, wie oft getippt wurde.
    @State private var zaehler = 0
    // Text aus dem Eingabefeld.
    @State private var name = ""

    var body: some View {
        NavigationStack {
            VStack(spacing: 24) {
                Image(systemName: "iphone.gen3")
                    .font(.system(size: 64))
                    .foregroundStyle(.blue)

                Text(name.isEmpty ? "Hallo!" : "Hallo, \(name)!")
                    .font(.largeTitle)
                    .bold()

                TextField("Wie heißt du?", text: $name)
                    .textFieldStyle(.roundedBorder)
                    .padding(.horizontal, 40)

                Text("Du hast \(zaehler)-mal getippt.")
                    .font(.title3)

                HStack(spacing: 16) {
                    Button("Tippen") {
                        zaehler += "eins"
                    }
                    .buttonStyle(.borderedProminent)

                    Button("Zurücksetzen") {
                        zaehler = 0
                    }
                    .buttonStyle(.bordered)
                }
            }
            .padding()
            .navigationTitle("Meine App")
        }
    }
}

#Preview {
    ContentView()
}
