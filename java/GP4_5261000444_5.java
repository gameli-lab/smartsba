// Q5. Menu-Driven Program (Do-While loop)
// Write a program that displays a menu:
// 1. Print Hello
// 2. Print Goodbye
// 3. Exit
// The program should keep running until the user chooses option 3 (use do-while).

import java.util.Scanner;

public class GP4_5261000444_5{
    public static void main(String[] args) {
        Scanner input = new Scanner(System.in);
        boolean action = false;
        do {
            System.out.println();
            System.out.println("What will you want to do?");
            System.out.println("---------------------------------------------");
            System.out.println("1. Print Hello");
            System.out.println("2. Print Goodbye");
            System.out.println("3. Exit");
            System.out.println();
            int sel = input.nextInt();
            if (sel == 1) {
                System.out.println();
                System.out.println("Hello Boss, you are welcome.");
                System.out.println("================================================");
                System.out.println();
                action =true;
            }else if (sel == 2) {
                System.out.println();
                System.out.println("Goodbye Boss, we were glad serving you.");
                System.out.println("================================================");
                System.out.println();
                action =true;
            }else if (sel == 3) {
                System.out.println();
                System.out.println("Thanks for patronising us. See you next time.");
                System.out.println("================================================");
                System.out.println();
                action =false;
            }
        } while (action);
        input.close();
    }
}