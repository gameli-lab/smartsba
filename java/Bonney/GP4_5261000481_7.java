// Q7. Pattern Printing (Nested Loops)
// Using nested loops, print the following patterns for n = 5:

// Pattern 1:
// *
// **
// ***
// ****
// *****

// Pattern 2:
//     *
//    **
//   ***
//  ****
// *****



public class GP4_5261000481_7 {

    public static void main(String[] args) {
        int n = 5;
        System.out.println("Pattern 1:");
        for(int i = 1; i <= n; i++){
            for(int j = 1; j <= i; j++){
                System.out.print("*");
            }
            System.out.println();
        }
        System.out.println();
        System.out.println("Pattern 2:");
        for(int i = 1; i <= n; i++){
            for(int j = n; j > i; j--){
                System.out.print(" ");
            }
            for(int k = 1; k <= i; k++){
                System.out.print("*");
            }
            System.out.println();
        }
    }
}